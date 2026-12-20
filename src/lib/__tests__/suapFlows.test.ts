import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Flow = {
  id: string;
  nome: string;
  gatilho?: string;
  etapas: string[];
  decisao?: { pergunta: string; opcoes: Array<{ rotulo: string; etapas: string[] }> };
  ativo: boolean;
  revisar?: boolean;
  origem?: string;
};
type FlowState = { version: number; flows: Flow[]; migratedAt: string };
type Cursor = { id: string; pos: number; ramo?: number };
type Resolved = { next: string; cursor: Cursor; decisao?: unknown } | null;
type Problem = { index: number; ramo?: number; message: string };
type FlowsApi = {
  STORAGE_KEY: string;
  DECISION_REF: string;
  migrateChains: (prefs: unknown) => Flow[];
  ensureMigrated: (raw: unknown, prefs: unknown) => { state: FlowState; migrated: boolean; count: number };
  importChains: (state: unknown, prefs: unknown, opts?: { force?: boolean }) => { state: FlowState; changed: boolean; added: number };
  normalizeFlow: (raw: unknown) => Flow;
  normalizeState: (raw: unknown) => FlowState;
  validateFlow: (flow: Flow, prefs: unknown) => Problem[];
  placementProblem: (steps: string[], pos: number, ref: string, prefs: unknown, opts?: { from?: number | null }) => string;
  branchPlacementProblem: (flow: Flow, ramo: number, pos: number, ref: string, prefs: unknown) => string;
  resolveNext: (state: unknown, prefs: unknown, source: string, cursor?: Cursor | null) => Resolved;
  chooseBranch: (state: unknown, prefs: unknown, cursor: Cursor, ramo: number) => (Resolved & { next: string }) | null;
  printupCursor: (state: unknown, prefs: unknown) => Cursor | null;
  flowsUsing: (state: unknown, ref: string) => Flow[];
  remapRef: (state: unknown, oldRef: string, newRef: string) => FlowState;
  validateTrigger: (gatilho: string, flowId: string, state: unknown, prefs: unknown) => string;
  load: (storage: unknown, prefs: unknown) => Promise<FlowState>;
};
type PrefsApi = { normalize: (raw: unknown) => Record<string, unknown> };

let flows: FlowsApi;
let prefsApi: PrefsApi;

beforeAll(() => {
  window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  const scope = globalThis as unknown as { SiagesFlows: FlowsApi; SiagesUserPreferences: PrefsApi };
  flows = scope.SiagesFlows;
  prefsApi = scope.SiagesUserPreferences;
});

// Preferências padrão: upload "up", encaminhamentos "encdg" (com despacho) e "encs".
const defaults = () => prefsApi.normalize(null);
const withChain = () => {
  const prefs = defaults() as { uploadShortcuts: Array<Record<string, unknown>> };
  return prefsApi.normalize({ ...prefs, uploadShortcuts: prefs.uploadShortcuts.map((item) => ({ ...item, nextAction: 'forward:encdg' })) });
};

describe('fluxos da extensao: migracao dos encadeamentos antigos', () => {
  it('transforma upload -> encaminhar a DG em fluxo e cria o fluxo pronto do printup', () => {
    const migrated = flows.migrateChains(withChain());
    const chain = migrated.find((flow) => flow.origem === 'migracao');
    expect(chain).toMatchObject({ etapas: ['upload:up', 'forward:encdg'], ativo: true });
    expect(migrated.find((flow) => flow.id === 'printup')).toMatchObject({ gatilho: 'printup', etapas: ['command:print', 'command:anexarcaptura'], origem: 'padrao' });
  });

  it('expande printup antigo em captura + anexo e marca para revisar a cadeia que quebra as regras', () => {
    const prefs = prefsApi.normalize({ ...defaults(), commandNextActions: { deducao: 'command:printup' } });
    const migrated = flows.migrateChains(prefs);
    expect(migrated.find((flow) => flow.etapas[0] === 'command:deducao')?.etapas).toEqual(['command:deducao', 'command:print', 'command:anexarcaptura']);
    const broken = flows.migrateChains({ ...defaults(), commandNextActions: { enc: 'command:upload' } });
    expect(broken.find((flow) => flow.etapas[0] === 'command:enc')).toMatchObject({ ativo: false, revisar: true });
  });

  it('migra uma vez so e grava o resultado', async () => {
    const values: Record<string, unknown> = {};
    const storage = { get: vi.fn(async (key: string) => ({ [key]: values[key] })), set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(values, entries); }) };
    const state = await flows.load(storage, withChain());
    expect(state.migratedAt).not.toBe('');
    expect(storage.set).toHaveBeenCalledTimes(1);
    await flows.load(storage, withChain());
    expect(storage.set).toHaveBeenCalledTimes(1);
  });
});

describe('fluxos da extensao: encadeamentos que chegam depois', () => {
  it('traz o encadeamento salvo nos atalhos mesmo quando os fluxos ja tinham sido criados sem ele', () => {
    // Perfil onde os fluxos nasceram sem o encadeamento (ex.: outro computador) e depois recebe up -> encdg.
    const empty = flows.ensureMigrated(null, defaults()).state;
    expect(empty.flows.map((flow) => flow.id)).toEqual(['printup']);
    const result = flows.ensureMigrated(empty, withChain());
    expect(result).toMatchObject({ migrated: true, count: 1 });
    expect(result.state.flows.map((flow) => flow.etapas.join(' > '))).toContain('upload:up > forward:encdg');
    expect(flows.ensureMigrated(result.state, withChain()).migrated).toBe(false);
  });

  it('nao recria fluxo importado que o usuario apagou, mas o botao Buscar nos atalhos traz de volta', () => {
    const migrated = flows.ensureMigrated(null, withChain()).state;
    const deleted = { ...migrated, flows: migrated.flows.filter((flow) => flow.origem !== 'migracao') };
    expect(flows.ensureMigrated(deleted, withChain()).migrated).toBe(false);
    const forced = flows.importChains(deleted, withChain(), { force: true });
    expect(forced.added).toBe(1);
    expect(forced.state.flows.filter((flow) => flow.id === 'printup')).toHaveLength(1);
  });
});

describe('fluxos da extensao: o que combina com o que', () => {
  it('bloqueia etapa depois de encaminhamento e acao do SIAFI depois de acao do SUAP', () => {
    const prefs = defaults();
    expect(flows.placementProblem(['upload:up', 'forward:encdg'], 2, 'upload:up', prefs)).toMatch(/termina/);
    expect(flows.placementProblem(['upload:up'], 1, 'command:print', prefs)).toMatch(/SIAFI/);
    expect(flows.placementProblem([], 0, 'command:anexarcaptura', prefs)).toMatch(/Não pode começar/);
    expect(flows.placementProblem(['command:deducao', 'command:print'], 2, 'command:anexarcaptura', prefs)).toBe('');
  });

  it('so segue dentro do fluxo iniciado pelo atalho dele: o atalho da acao roda so a acao', () => {
    const prefs = defaults();
    const state = { flows: [
      flows.normalizeFlow({ id: 'a', nome: 'A', gatilho: 'upf', etapas: ['upload:up', 'forward:encdg'] }),
      flows.normalizeFlow({ id: 'b', nome: 'B', gatilho: 'upfs', etapas: ['upload:up', 'forward:encs'] }),
    ] };
    expect(flows.resolveNext(state, prefs, 'upload:up')).toBeNull();
    expect(flows.resolveNext(state, prefs, 'upload:up', { id: 'a', pos: 0 })).toMatchObject({ next: 'forward:encdg', cursor: { id: 'a', pos: 1 } });
    expect(flows.resolveNext(state, prefs, 'upload:up', { id: 'b', pos: 0 })).toMatchObject({ next: 'forward:encs' });
  });

  it('fluxo sem atalho precisa de revisao e ganha atalho sugerido pela primeira etapa', () => {
    const prefs = defaults();
    const semAtalho = flows.normalizeFlow({ id: 'a', nome: 'A', etapas: ['upload:up', 'forward:encdg'] });
    expect(flows.validateFlow(semAtalho, prefs)[0].message).toMatch(/atalho do fluxo/);
    const migrated = flows.ensureMigrated({ flows: [semAtalho], migratedAt: '2026-12-19' }, prefs).state;
    expect(migrated.flows.find((flow) => flow.id === 'a')?.gatilho).toBe('upf');
    const chain = flows.ensureMigrated(null, withChain()).state.flows.find((flow) => flow.origem === 'migracao');
    expect(chain?.gatilho).toBe('upf');
  });

  it('o printup continua no anexo da captura', () => {
    const state = flows.ensureMigrated(null, defaults()).state;
    expect(flows.printupCursor(state, defaults())).toEqual({ id: 'printup', pos: 1 });
  });
});

describe('fluxos da extensao: decisoes', () => {
  const decisionFlow = () => flows.normalizeFlow({
    id: 'dec',
    nome: 'Com decisão',
    gatilho: 'decf',
    etapas: ['upload:up'],
    decisao: { pergunta: 'Precisa da DG?', opcoes: [{ rotulo: 'Sim', etapas: ['forward:encdg'] }, { rotulo: 'Não', etapas: [] }] },
  });

  it('pergunta depois do tronco e segue o caminho escolhido', () => {
    const prefs = defaults();
    const state = { flows: [decisionFlow()] };
    expect(flows.validateFlow(state.flows[0], prefs)).toEqual([]);
    const atDecision = flows.resolveNext(state, prefs, 'upload:up', { id: 'dec', pos: 0 });
    expect(atDecision).toMatchObject({ next: flows.DECISION_REF, cursor: { id: 'dec', pos: 1 } });
    const yes = flows.chooseBranch(state, prefs, atDecision!.cursor, 0);
    expect(yes).toMatchObject({ next: 'forward:encdg', cursor: { id: 'dec', pos: 1, ramo: 0 } });
    expect(flows.resolveNext(state, prefs, 'forward:encdg', yes!.cursor)).toBeNull();
    expect(flows.chooseBranch(state, prefs, atDecision!.cursor, 1)?.next).toBe('');
  });

  it('recusa decisao depois de etapa que encerra e caminho que nao combina', () => {
    const prefs = defaults();
    const afterEnd = flows.normalizeFlow({ gatilho: 'encf', etapas: ['forward:encdg'], decisao: { opcoes: [{ etapas: [] }, { etapas: [] }] } });
    expect(flows.validateFlow(afterEnd, prefs)[0].message).toMatch(/decisão/);
    expect(flows.branchPlacementProblem(decisionFlow(), 1, 0, 'command:print', prefs)).toMatch(/SIAFI/);
    const wrongBranch = flows.normalizeFlow({ gatilho: 'upf', etapas: ['upload:up'], decisao: { opcoes: [{ etapas: ['command:print'] }, { etapas: [] }] } });
    expect(flows.validateFlow(wrongBranch, prefs)).toEqual([expect.objectContaining({ ramo: 0, index: 0 })]);
  });

  it('troca o atalho renomeado tambem dentro dos caminhos e desliga o fluxo quando o atalho some', () => {
    const state = { flows: [decisionFlow()] };
    expect(flows.flowsUsing(state, 'forward:encdg')).toHaveLength(1);
    const renamed = flows.remapRef(state, 'forward:encdg', 'forward:encdire');
    expect(renamed.flows[0].decisao?.opcoes[0].etapas).toEqual(['forward:encdire']);
    const removed = flows.remapRef(state, 'forward:encdg', '');
    expect(removed.flows[0]).toMatchObject({ ativo: false, revisar: true });
  });
});

describe('fluxos da extensao: atalho proprio', () => {
  it('nao aceita atalho ja usado, comando da paleta ou atalho de outro fluxo', () => {
    const prefs = defaults();
    const state = { flows: [flows.normalizeFlow({ id: 'x', nome: 'X', gatilho: 'fliq', etapas: ['upload:up'] })] };
    expect(flows.validateTrigger('up', 'novo', state, prefs)).toMatch(/em uso/);
    expect(flows.validateTrigger('enc', 'novo', state, prefs)).toMatch(/comando/);
    expect(flows.validateTrigger('fliq', 'novo', state, prefs)).toMatch(/fluxo "X"/);
    expect(flows.validateTrigger('fliq', 'x', state, prefs)).toBe('');
    expect(flows.validateTrigger('printup', 'printup', state, prefs)).toBe('');
  });
});

describe('flows-sync da extensao', () => {
  type SyncModule = {
    FLOWS_KEY: string;
    STATE_KEY: string;
    createFlowsSync: (deps: Record<string, unknown>) => { reconcile: () => Promise<Record<string, unknown>> };
  };
  const load = () => {
    const scope: Record<string, unknown> = {};
    new Function('globalThis', readFileSync(extensionFixturePath('flows-sync.js'), 'utf8'))(scope);
    return scope.SiagesFlowsSync as SyncModule;
  };
  const storage = (values: Record<string, unknown>) => ({
    get: vi.fn(async (key: string) => (key in values ? { [key]: values[key] } : {})),
    set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(values, entries); }),
  });
  const flow = (id: string) => ({ id, nome: id, etapas: ['upload:up'], ativo: true });

  it('une os fluxos dos dois lados na primeira sincronizacao e envia o resultado', async () => {
    const mod = load();
    const syncValues: Record<string, unknown> = { [mod.FLOWS_KEY]: { version: 1, flows: [flow('local')], migratedAt: '2026-12-19' } };
    let remote: unknown = { version: 1, flows: [flow('conta')], migratedAt: '2026-12-18' };
    const fetchRest = vi.fn(async (path: string, _token: string, options?: { method?: string; body?: string }) => {
      expect(path).toContain('extension_flows');
      if (options?.method === 'POST') { remote = JSON.parse(options.body!).flows; return null; }
      return [{ flows: remote }];
    });
    const api = mod.createFlowsSync({ syncStorage: storage(syncValues), localStorage: storage({}), getAccessToken: async () => 't', fetchRest });
    expect(await api.reconcile()).toMatchObject({ ok: true, pushed: true, pulled: true });
    const ids = (syncValues[mod.FLOWS_KEY] as FlowState).flows.map((item) => item.id);
    expect(ids).toEqual(['conta', 'local']);
    expect((remote as FlowState).flows.map((item) => item.id)).toEqual(['conta', 'local']);
  });

  it('perfil sem fluxos recebe os da conta; sem sessao nao faz nada', async () => {
    const mod = load();
    const syncValues: Record<string, unknown> = {};
    const fetchRest = vi.fn(async () => [{ flows: { version: 1, flows: [flow('conta')], migratedAt: '2026-12-18' } }]);
    const api = mod.createFlowsSync({ syncStorage: storage(syncValues), localStorage: storage({}), getAccessToken: async () => 't', fetchRest });
    expect(await api.reconcile()).toMatchObject({ ok: true, pulled: true });
    expect((syncValues[mod.FLOWS_KEY] as FlowState).migratedAt).toBe('2026-12-18');
    const offline = mod.createFlowsSync({ syncStorage: storage({}), localStorage: storage({}), getAccessToken: async () => null, fetchRest });
    expect(await offline.reconcile()).toMatchObject({ ok: false, skipped: 'sem-sessao' });
  });
});

describe('pacote da extensao: editor de fluxos', () => {
  it('carrega o editor no popup e a sincronizacao no service worker', () => {
    const popupHtml = readFileSync(extensionFixturePath('popup.html'), 'utf8');
    expect(popupHtml).toContain('data-section="templates-flows"');
    expect(popupHtml).toContain('<script src="flow-editor.js"></script>');
    expect(popupHtml.indexOf('user-preferences.js')).toBeLessThan(popupHtml.indexOf('flow-editor.js'));
    expect(readFileSync(extensionFixturePath('background.js'), 'utf8')).toContain("importScripts('flows-sync.js')");
    const palette = readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
    expect(palette).toContain("parsed.id === 'decisao'");
    expect(palette).toContain('function showFlowDecision');
  });
});
