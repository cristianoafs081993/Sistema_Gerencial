import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

type ForwardShortcut = { shortcut: string; title: string; semDespacho?: boolean; despacho: string; campus: { id: string; text: string } | null; setor: { id: string; text: string } | null; papel: string };
type UploadShortcut = { shortcut: string; title: string; tipoConferencia: string; tipoDocumento: string; assunto: string };
type DocumentShortcut = { shortcut: string; title: string; templateId: string; assunto: string; texto: string };
type Preferences = { version: number; forwardShortcuts: ForwardShortcut[]; uploadShortcuts: UploadShortcut[]; documentShortcuts: DocumentShortcut[]; upload: Record<string, string>; despacho: Record<string, string>; hiddenSummaryBlocks: string[] };
type PreferencesApi = {
  STORAGE_KEY: string;
  MAX_FORWARD_SHORTCUTS: number;
  normalize: (raw: unknown) => Preferences;
  normalizeForwardShortcut: (raw: unknown) => ForwardShortcut;
  validateForwardShortcut: (item: ForwardShortcut, others?: Array<{ shortcut: string }>) => string;
  validateUploadShortcut: (item: UploadShortcut, others?: Array<{ shortcut: string }>) => string;
  validateDocumentShortcut: (item: DocumentShortcut, others?: Array<{ shortcut: string }>) => string;
  normalizeDocumentShortcut: (raw: unknown) => DocumentShortcut;
  allShortcuts: (preferences: Preferences) => Array<{ shortcut: string; kind: string; index: number }>;
  documentContentHtml: (text: string) => string;
  uploadTitle: (item: Partial<UploadShortcut>) => string;
  documentTitle: (item: Partial<DocumentShortcut>) => string;
  forwardTitle: (item: ForwardShortcut) => string;
  parsePapelOrder: (value: unknown) => number;
  formatPapelOrder: (order: number) => string;
  describePapel: (value: unknown) => string;
  despachoModelo: (raw: unknown) => Record<string, string> | null;
  load: (storage: { get: (key: string) => Promise<Record<string, unknown>> }) => Promise<Preferences>;
  save: (raw: unknown, storage: { set: (value: Record<string, unknown>) => Promise<void> }) => Promise<Preferences>;
};

let api: PreferencesApi;
const forward = (overrides: Partial<ForwardShortcut> = {}) => ({
  shortcut: 'encfin', title: '', despacho: 'Para pagamento.', campus: { id: '3', text: 'CN' }, setor: { id: '900', text: 'COFIN/CN' }, papel: 'CONTADOR', ...overrides,
});

beforeAll(() => {
  window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  api = (globalThis as unknown as { SiagesUserPreferences: PreferencesApi }).SiagesUserPreferences;
});

describe('preferências do servidor na extensão', () => {
  it('começa com o encdg da DG/CN, o encs sem despacho e os valores atuais do upload, sem textos de despacho personalizados', () => {
    const preferences = api.normalize(null);
    expect(preferences.forwardShortcuts).toEqual([
      {
        shortcut: 'encdg',
        title: 'Encaminhar à DG para Autorização de Pagamento',
        semDespacho: false,
        despacho: 'Ao Diretor geral para autorização de pagamento',
        campus: { id: '3', text: 'CN' },
        setor: { id: '841', text: 'DG/CN' },
        papel: '',
      },
      {
        shortcut: 'encs',
        title: 'Encaminhar sem despacho',
        semDespacho: true,
        despacho: '',
        campus: null,
        setor: null,
        papel: '',
      },
    ]);
    expect(preferences.uploadShortcuts).toEqual([{ shortcut: 'up', title: 'Upload de liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação' }]);
    expect(preferences.upload).toEqual({ tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação' });
    expect(preferences.documentShortcuts).toEqual([]);
    expect(api.despachoModelo(preferences)).toBeNull();
  });

  it('mantém a lista vazia quando o servidor remove todos os atalhos', () => {
    expect(api.normalize({ forwardShortcuts: [] }).forwardShortcuts).toEqual([]);
  });

  it('normaliza o atalho e descarta itens inválidos, duplicados ou além do limite', () => {
    const many = Array.from({ length: 20 }, (_, index) => forward({ shortcut: `enc${'abcdefghijklmnopqrstu'[index]}x` }));
    const preferences = api.normalize({
      forwardShortcuts: [
        forward({ shortcut: ' EncFin ', despacho: '  Linha 1  \r\n\r\n\r\n  Linha   2 ' }),
        forward({ shortcut: 'encfin' }),
        forward({ shortcut: 'upload' }),
        forward({ shortcut: 'enc2' }),
        forward({ shortcut: 'encsem', setor: null }),
        ...many,
      ],
    });
    expect(preferences.forwardShortcuts[0]).toMatchObject({ shortcut: 'encfin', despacho: 'Linha 1\n\nLinha 2' });
    expect(preferences.forwardShortcuts.map((item) => item.shortcut)).not.toContain('upload');
    expect(preferences.forwardShortcuts.map((item) => item.shortcut)).not.toContain('enc2');
    expect(preferences.forwardShortcuts.filter((item) => item.shortcut === 'encfin')).toHaveLength(1);
    expect(preferences.forwardShortcuts).toHaveLength(api.MAX_FORWARD_SHORTCUTS);
  });

  it('explica por que um atalho não pode ser salvo', () => {
    const others = [api.normalizeForwardShortcut(forward())];
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'e' })))).toContain('2 a 15 letras');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'enc' })))).toContain('já é um comando da paleta');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'encs' })))).toBe('');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'capa' })))).toBe('');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'desp' })))).toBe('');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'acao' })))).toBe('');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward()), others)).toContain('já está em uso');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ campus: null })))).toContain('campus');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ setor: { id: 'abc', text: 'X' } })))).toContain('setor');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward()))).toBe('');
  });

  it('usa o setor no nome quando o servidor não define um título', () => {
    expect(api.forwardTitle(api.normalizeForwardShortcut(forward()))).toBe('Encaminhar para COFIN/CN');
    expect(api.forwardTitle(api.normalizeForwardShortcut(forward({ title: 'Mandar à COFIN' })))).toBe('Mandar à COFIN');
  });

  it('interpreta e descreve perfil em branco, por nome ou pela ordem no SUAP', () => {
    expect(api.parsePapelOrder('')).toBe(0);
    expect(api.parsePapelOrder('CONTADOR')).toBe(0);
    expect(api.parsePapelOrder('#0')).toBe(0);
    expect(api.parsePapelOrder('#2')).toBe(2);
    expect(api.formatPapelOrder(3)).toBe('#3');
    expect(api.formatPapelOrder(0)).toBe('');
    expect(api.describePapel('')).toBe('');
    expect(api.describePapel('#2')).toBe('2º perfil');
    expect(api.describePapel('CONTADOR')).toBe('perfil CONTADOR');
  });

  it('envia ao SIAGES só os textos de despacho personalizados', () => {
    expect(api.despachoModelo({ despacho: { destinatario: ' À COFIN do Campus {campus} ', assunto: '', fecho: 'Respeitosamente,' } })).toEqual({
      destinatario: 'À COFIN do Campus {campus}',
      fecho: 'Respeitosamente,',
    });
  });

  it('lê e grava em chrome.storage.sync e recusa conteúdo acima de 8 KB', async () => {
    const store: Record<string, unknown> = {};
    const storage = {
      get: vi.fn(async (key: string) => ({ [key]: store[key] })),
      set: vi.fn(async (value: Record<string, unknown>) => { Object.assign(store, value); }),
    };
    const saved = await api.save({ forwardShortcuts: [forward()], upload: { tipoDocumento: 'Nota Fiscal' } }, storage);
    expect(storage.set).toHaveBeenCalledWith({ [api.STORAGE_KEY]: saved });
    expect((await api.load(storage)).upload).toEqual({ tipoConferencia: 'Cópia Simples', tipoDocumento: 'Nota Fiscal', assunto: 'Liquidação' });

    const huge = Array.from({ length: 10 }, (_, index) => forward({ shortcut: `enc${'abcdefghij'[index]}z`, despacho: 'x'.repeat(1900) }));
    await expect(api.save({ forwardShortcuts: huge }, storage)).rejects.toThrow('limite de 8 KB');
  });

  it('transforma o upload único antigo no atalho "up" e usa o primeiro upload como padrão', () => {
    const legacy = api.normalize({ upload: { tipoDocumento: 'Nota Fiscal' } });
    expect(legacy.uploadShortcuts).toEqual([{ shortcut: 'up', title: 'Upload de liquidação', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Nota Fiscal', assunto: 'Liquidação' }]);

    const custom = api.normalize({
      uploadShortcuts: [
        { shortcut: 'upnf', title: 'Nota fiscal', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Nota Fiscal', assunto: '' },
        { shortcut: 'upsem', tipoDocumento: '' },
        { shortcut: 'upnf', tipoDocumento: 'Duplicado' },
      ],
      upload: { tipoDocumento: 'Ignorado' },
    });
    expect(custom.uploadShortcuts.map((item) => item.shortcut)).toEqual(['upnf']);
    expect(custom.upload).toEqual({ tipoConferencia: 'Cópia Simples', tipoDocumento: 'Nota Fiscal', assunto: '' });
    expect(api.uploadTitle({ tipoDocumento: 'Nota Fiscal' })).toBe('Upload: Nota Fiscal');
    expect(api.normalize({ uploadShortcuts: [] }).upload).toEqual({ tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação' });
  });

  it('valida atalhos de documento e não repete atalho entre as três listas', () => {
    const doc = (overrides = {}) => api.normalizeDocumentShortcut({ shortcut: 'despliq', title: '', templateId: '1026154', assunto: 'Liquidação', texto: 'Texto', ...overrides });
    expect(api.validateDocumentShortcut(doc())).toBe('');
    expect(api.validateDocumentShortcut(doc({ templateId: 'abc' }))).toContain('ID do documento modelo');
    expect(api.validateDocumentShortcut(doc({ assunto: '' }))).toContain('assunto');
    expect(api.validateDocumentShortcut(doc({ shortcut: 'vis' }))).toContain('já é um comando da paleta');
    expect(api.validateDocumentShortcut(doc({ shortcut: 'desp' }))).toBe('');
    expect(api.documentTitle(doc())).toBe('Documento: Liquidação');

    const preferences = api.normalize({
      forwardShortcuts: [forward({ shortcut: 'encfin' })],
      uploadShortcuts: [{ shortcut: 'encfin', tipoDocumento: 'Nota' }, { shortcut: 'up', tipoDocumento: 'Liquidação' }],
      documentShortcuts: [doc({ shortcut: 'up' }), doc()],
    });
    expect(preferences.uploadShortcuts.map((item) => item.shortcut)).toEqual(['up']);
    expect(preferences.documentShortcuts.map((item) => item.shortcut)).toEqual(['despliq']);
    expect(api.allShortcuts(preferences)).toEqual([
      { shortcut: 'encfin', kind: 'forward', index: 0 },
      { shortcut: 'up', kind: 'upload', index: 0 },
      { shortcut: 'despliq', kind: 'document', index: 0 },
    ]);
    expect(api.validateUploadShortcut({ shortcut: 'despliq', title: '', tipoConferencia: '', tipoDocumento: 'Nota', assunto: '' }, api.allShortcuts(preferences))).toContain('já está em uso');
  });

  it('reconhece o encdg de fábrica e monta o encdg da DG de outro campus', () => {
    const prefs = api as unknown as {
      campusSiglaForUasg: (uasg: string) => string;
      isCampusDefaultForward: (item: unknown) => boolean;
      campusDefaultForward: (campus: unknown, setor: unknown) => ForwardShortcut;
    };
    expect(prefs.campusSiglaForUasg('158366')).toBe('CN');
    expect(prefs.campusSiglaForUasg('158365')).toBe('MO');
    expect(prefs.campusSiglaForUasg('158155')).toBe('');
    const mossoro = prefs.campusDefaultForward({ id: '9', text: 'MO' }, { id: '1500', text: 'DG/MO' });
    expect(mossoro).toMatchObject({ shortcut: 'encdg', title: 'Encaminhar à DG para Autorização de Pagamento', campus: { id: '9', text: 'MO' }, setor: { id: '1500', text: 'DG/MO' } });
    expect(prefs.isCampusDefaultForward(api.normalize(null).forwardShortcuts[0])).toBe(true);
    expect(prefs.isCampusDefaultForward(mossoro)).toBe(true);
    expect(prefs.isCampusDefaultForward({ ...mossoro, title: 'Outro nome' })).toBe(false);
    expect(prefs.isCampusDefaultForward({ ...mossoro, setor: { id: '900', text: 'COFIN/MO' } })).toBe(false);
  });

  it('converte o texto do documento em parágrafos HTML seguros para o editor do SUAP', () => {
    expect(api.documentContentHtml('À Direção-Geral.\n\nValor <R$ 10>\nlinha 2')).toBe('<p>À Direção-Geral.</p><p>Valor &lt;R$ 10&gt;<br>linha 2</p>');
    expect(api.documentContentHtml('')).toBe('');
  });

  it('guarda dos modelos de despacho só o que difere do padrão e envia ao SIAGES', () => {
    const prefs = api as unknown as {
      despachoTemplate: (raw: unknown, finalidade: string) => Record<string, string>;
      isDespachoCustomized: (raw: unknown, finalidade: string) => boolean;
    };
    const padraoPafe = prefs.despachoTemplate(null, 'pafe');
    const normalized = api.normalize({
      despachoModelos: {
        pafe: { ...padraoPafe, corpo: '  PAFE {valor}  ' },
        servico: { ...prefs.despachoTemplate(null, 'servico') },
        inexistente: { corpo: 'x' },
      },
    }) as unknown as { despachoModelos: Record<string, Record<string, string>> };
    expect(normalized.despachoModelos).toEqual({ pafe: { corpo: 'PAFE {valor}' } });
    expect(prefs.despachoTemplate(normalized, 'pafe')).toEqual({ ...padraoPafe, corpo: 'PAFE {valor}' });
    expect(prefs.isDespachoCustomized(normalized, 'pafe')).toBe(true);
    expect(prefs.isDespachoCustomized(normalized, 'servico')).toBe(false);
    expect(api.despachoModelo(normalized)).toEqual({ modelos: { pafe: { corpo: 'PAFE {valor}' } } });
    expect(api.despachoModelo(null)).toBeNull();
  });

  it('guarda o atalho personalizado dos comandos fixos e o reserva para as listas', () => {
    const prefs = api as unknown as {
      validateCommandShortcut: (id: string, shortcut: string, others?: Array<{ shortcut: string }>) => string;
      commandShortcut: (raw: unknown, id: string) => string;
    };
    const normalized = api.normalize({
      commandShortcuts: { condh: ' RP ', solrecfin: 'sf', vis: 'rp', enc: 'enc', upload: 'cie', capa: 'aa', desp: 'bb', acao: 'cc', encs: 'dd', inexistente: 'xx' },
      forwardShortcuts: [forward({ shortcut: 'sf' }), forward({ shortcut: 'encfin' })],
    }) as unknown as { commandShortcuts: Record<string, string>; forwardShortcuts: ForwardShortcut[] };
    // Comando repetido (vale o primeiro da lista de comandos), igual ao padrão, reservado, removido ou desconhecido é
    // descartado; a lista de encaminhamentos não repete o atalho.
    expect(normalized.commandShortcuts).toEqual({ vis: 'rp', solrecfin: 'sf' });
    expect(normalized.forwardShortcuts.map((item) => item.shortcut)).toEqual(['encfin']);
    expect(prefs.commandShortcut(normalized, 'vis')).toBe('rp');
    expect(prefs.commandShortcut(normalized, 'condh')).toBe('condh');
    expect(prefs.commandShortcut(normalized, 'ne')).toBe('ne');
    expect(prefs.validateCommandShortcut('condh', 'condh')).toBe('');
    expect(prefs.validateCommandShortcut('ne', 'print')).toContain('já é um comando da paleta');
    expect(prefs.validateCommandShortcut('ne', 'x')).toContain('2 a 15 letras');
    expect(api.validateForwardShortcut(api.normalizeForwardShortcut(forward({ shortcut: 'solrecfin' })))).toContain('já é um comando da paleta');
  });

  it('agrupa cada comando fixo da paleta pelo sistema em que é usado', () => {
    const prefs = api as unknown as {
      PALETTE_COMMAND_SYSTEMS: Array<{ id: string; label: string; description: string }>;
      PALETTE_COMMANDS: Array<{ id: string; system: string; shortcut: string }>;
    };
    const systemIds = prefs.PALETTE_COMMAND_SYSTEMS.map((system) => system.id);
    expect(systemIds).toEqual(['suap', 'siafi', 'siages']);
    expect(prefs.PALETTE_COMMANDS.every((command) => systemIds.includes(command.system))).toBe(true);
    const ids = prefs.PALETTE_COMMANDS.map((command) => command.id);
    expect(ids).not.toContain('capa');
    expect(ids).not.toContain('desp');
    expect(ids).not.toContain('acao');
    expect(ids).not.toContain('encs');
    expect(prefs.PALETTE_COMMANDS.filter((command) => command.system === 'suap')).toHaveLength(8);
    expect(prefs.PALETTE_COMMANDS.filter((command) => command.system === 'siafi')).toHaveLength(7);
    expect(prefs.PALETTE_COMMANDS.filter((command) => command.system === 'siages')).toHaveLength(8);
  });

  it('suporta encaminhamento sem despacho opcional e migra encs da versão 1', () => {
    const prefs = api as unknown as {
      isCampusDefaultForward: (item: unknown) => boolean;
      cloneDefaultSemDespacho: () => ForwardShortcut;
    };
    const bareSemDespacho = api.normalizeForwardShortcut({ shortcut: 'encs', semDespacho: true, despacho: 'ignorado' });
    expect(bareSemDespacho).toEqual({
      shortcut: 'encs',
      title: '',
      semDespacho: true,
      despacho: '',
      campus: null,
      setor: null,
      papel: '',
    });
    expect(api.validateForwardShortcut(bareSemDespacho)).toBe('');
    expect(api.forwardTitle(bareSemDespacho)).toBe('Encaminhar sem despacho');

    const campusOnly = api.normalizeForwardShortcut({ shortcut: 'encs', semDespacho: true, campus: { id: '3', text: 'CN' } });
    expect(api.validateForwardShortcut(campusOnly)).toContain('setor');
    const setorOnly = api.normalizeForwardShortcut({ shortcut: 'encs', semDespacho: true, setor: { id: '900', text: 'COFIN/CN' } });
    expect(api.validateForwardShortcut(setorOnly)).toContain('campus');

    const withDest = api.normalizeForwardShortcut({
      shortcut: 'encs',
      semDespacho: true,
      campus: { id: '3', text: 'CN' },
      setor: { id: '841', text: 'DG/CN' },
      papel: 'CONTADOR',
    });
    expect(api.validateForwardShortcut(withDest)).toBe('');
    expect(api.forwardTitle(withDest)).toBe('Encaminhar sem despacho para DG/CN');
    expect(prefs.isCampusDefaultForward(withDest)).toBe(false);
    expect(prefs.cloneDefaultSemDespacho().shortcut).toBe('encs');

    const migratedCustom = api.normalize({
      version: 1,
      forwardShortcuts: [forward({ shortcut: 'encdg' })],
      commandShortcuts: { encs: 'semd' },
    });
    expect(migratedCustom.forwardShortcuts.map((item) => ({ shortcut: item.shortcut, semDespacho: item.semDespacho }))).toEqual([
      { shortcut: 'encdg', semDespacho: false },
      { shortcut: 'semd', semDespacho: true },
    ]);

    const migratedEmpty = api.normalize({ version: 1, forwardShortcuts: [] });
    expect(migratedEmpty.forwardShortcuts.map((item) => item.shortcut)).toEqual(['encs']);

    const v2Empty = api.normalize({ version: 2, forwardShortcuts: [] });
    expect(v2Empty.forwardShortcuts).toEqual([]);
  });

  it('guarda só os blocos do Resumo conhecidos que o servidor ocultou', () => {
    expect(api.normalize(null).hiddenSummaryBlocks).toEqual([]);
    expect(api.normalize({ hiddenSummaryBlocks: ['lista-credores', 'inexistente', 'conclusao', 'conclusao'] }).hiddenSummaryBlocks).toEqual(['conclusao', 'lista-credores']);
    // O bloco "Processo" saiu do Resumo (o número é copiado no título da página); preferência antiga é descartada.
    expect(api.normalize({ hiddenSummaryBlocks: ['processo'] }).hiddenSummaryBlocks).toEqual([]);
    expect(api.normalize({ hiddenSummaryBlocks: 'processo' }).hiddenSummaryBlocks).toEqual([]);
  });

  it('normaliza a política administrativa de blocos visíveis para os outros usuários', () => {
    const policyApi = api as unknown as {
      SUMMARY_BLOCKS_POLICY_KEY: string;
      SUMMARY_BLOCKS_POLICY_SETTING_KEY: string;
      normalizeSummaryBlocksPolicy: (raw: unknown) => string[];
    };
    expect(policyApi.SUMMARY_BLOCKS_POLICY_KEY).toBe('siages-summary-blocks-policy');
    expect(policyApi.SUMMARY_BLOCKS_POLICY_SETTING_KEY).toBe('extension_summary_blocks_policy');
    expect(policyApi.normalizeSummaryBlocksPolicy(null)).toEqual([]);
    expect(policyApi.normalizeSummaryBlocksPolicy(['lista-credores', 'inexistente', 'conclusao', 'conclusao'])).toEqual(['conclusao', 'lista-credores']);
    expect(policyApi.normalizeSummaryBlocksPolicy({ hiddenBlocks: ['caminho-processo', 'processo'] })).toEqual(['caminho-processo']);
    expect(policyApi.normalizeSummaryBlocksPolicy({ value: { hiddenBlocks: ['dados-bancarios', 'beneficiario'] } })).toEqual(['beneficiario', 'dados-bancarios']);
  });

  it('volta aos padrões quando o armazenamento falha', async () => {
    const preferences = await api.load({ get: vi.fn().mockRejectedValue(new Error('indisponível')) });
    expect(preferences.forwardShortcuts[0].shortcut).toBe('encdg');
  });

  it('guarda a próxima ação do despacho de liquidação por finalidade, só como origem do fluxo', () => {
    const chainApi = api as unknown as {
      validateNextAction: (sourceRef: unknown, targetRef: unknown, prefs: unknown) => string;
      getNextAction: (prefs: unknown, ref: unknown) => string;
      listChainTargetGroups: (sourceRef: unknown, prefs: unknown) => Array<{ id: string; items: Array<{ ref: string }> }>;
      remapNextActionRefs: (prefs: unknown, oldRef: unknown, newRef: unknown) => { despachoNextActions: Record<string, string> };
    };
    const prefs = api.normalize({
      despachoNextActions: { servico: 'forward:encdg', pafe: 'command:deducao', inexistente: 'forward:encdg', projeto: 'forward:naoexiste' },
    }) as Preferences & { despachoNextActions: Record<string, string> };
    // Alvo do SIAFI, finalidade desconhecida e atalho inexistente saem na normalização.
    expect(prefs.despachoNextActions).toEqual({ servico: 'forward:encdg' });
    expect(chainApi.getNextAction(prefs, 'despacho:servico')).toBe('forward:encdg');
    expect(chainApi.getNextAction(prefs, 'despacho:aquisicao')).toBe('');
    // O despacho não pode ser destino de outra automação.
    expect(chainApi.validateNextAction('forward:encdg', 'despacho:servico', prefs)).not.toBe('');
    expect(chainApi.listChainTargetGroups('forward:encdg', prefs).flatMap((group) => group.items.map((item) => item.ref))).not.toContain('despacho:servico');
    expect(chainApi.listChainTargetGroups('despacho:servico', prefs).map((group) => group.id)).toEqual(['forward', 'upload', 'command']);
    // Renomear o atalho de destino acompanha o despacho.
    expect(chainApi.remapNextActionRefs(prefs, 'forward:encdg', 'forward:encdir').despachoNextActions).toEqual({ servico: 'forward:encdir' });
  });

  it('valida, normaliza, lista, remapeia e quebra ciclos do encadeamento automático', () => {
    const chainApi = api as unknown as {
      COMMAND_CHAIN_RULES: Record<string, { fromScope: string; toScope: string }>;
      canCommandChainFrom: (id: string) => boolean;
      canCommandChainTo: (id: string) => boolean;
      validateNextAction: (sourceRef: unknown, targetRef: unknown, prefs: unknown) => string;
      listChainTargetGroups: (sourceRef: unknown, prefs: unknown) => Array<{ id: string; label: string; items: Array<{ ref: string; shortLabel: string }> }>;
      remapNextActionRefs: (prefs: unknown, oldRef: unknown, newRef: unknown) => Preferences & { commandNextActions: Record<string, string> };
      findDependentNextActions: (prefs: unknown, targetRef: unknown) => Array<{ ref: string; shortLabel: string }>;
    };

    // Sem fluxo habilitado, nextAction fica omitido nos atalhos padrão.
    const defaults = api.normalize(null) as Preferences & { commandNextActions: Record<string, string> };
    expect('nextAction' in defaults.forwardShortcuts[0]).toBe(false);
    expect('nextAction' in defaults.uploadShortcuts[0]).toBe(false);
    expect(defaults.commandNextActions).toEqual({});

    // Regras restritas aos comandos operacionais atuais (sem buscas e sem removidos capa/desp/acao).
    expect(chainApi.canCommandChainFrom('enc')).toBe(true);
    expect(chainApi.canCommandChainFrom('ddf055')).toBe(true);
    expect(chainApi.canCommandChainFrom('printup')).toBe(true);
    expect(chainApi.canCommandChainTo('printup')).toBe(true);
    expect(chainApi.canCommandChainFrom('condh')).toBe(false);
    expect(chainApi.canCommandChainTo('condh')).toBe(false);
    expect(chainApi.canCommandChainFrom('vis')).toBe(false);
    expect(chainApi.canCommandChainTo('vis')).toBe(true);
    expect(chainApi.canCommandChainFrom('solrecfin')).toBe(false);
    expect(chainApi.canCommandChainTo('solrecfin')).toBe(true);

    // Cadeia válida entre categorias e ponte SIAFI -> SUAP via printup.
    const valid = api.normalize({
      forwardShortcuts: [
        forward({ shortcut: 'encdg', nextAction: 'command:vis' }),
        forward({ shortcut: 'encs', semDespacho: true }),
      ],
      uploadShortcuts: [
        { shortcut: 'up', title: 'Upload', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'document:despliq' },
      ],
      documentShortcuts: [
        { shortcut: 'despliq', title: 'Despacho', templateId: '1026154', assunto: 'Liquidação', texto: 'Corpo', nextAction: 'forward:encdg' },
      ],
      commandNextActions: {
        deducao: 'command:ddf055',
        ddf055: 'command:printup',
        printup: 'forward:encdg',
        print: 'command:solrecfin',
      },
    }) as Preferences & { commandNextActions: Record<string, string> };

    expect((valid.forwardShortcuts[0] as ForwardShortcut & { nextAction?: string }).nextAction).toBe('command:vis');
    expect((valid.uploadShortcuts[0] as UploadShortcut & { nextAction?: string }).nextAction).toBe('document:despliq');
    expect((valid.documentShortcuts[0] as DocumentShortcut & { nextAction?: string }).nextAction).toBe('forward:encdg');
    expect(valid.commandNextActions).toEqual({
      deducao: 'command:ddf055',
      ddf055: 'command:printup',
      printup: 'forward:encdg',
      print: 'command:solrecfin',
    });

    // Rejeita autoencadeamento, alvo inexistente, incompatível entre sistemas e ciclos.
    expect(chainApi.validateNextAction('forward:encdg', 'forward:encdg', valid)).toContain('si mesmo');
    expect(chainApi.validateNextAction('forward:encdg', 'forward:inexistente', valid)).toContain('não existe');
    expect(chainApi.validateNextAction('forward:encdg', 'command:deducao', valid)).toContain('não é compatível');
    expect(chainApi.validateNextAction('command:print', 'forward:encdg', valid)).toContain('não é compatível');
    expect(chainApi.validateNextAction('command:vis', 'forward:encdg', valid)).toContain('não suporta');
    expect(chainApi.validateNextAction('command:vis', 'upload:up', valid)).toContain('não suporta');
    expect(chainApi.validateNextAction('forward:encdg', 'upload:up', {
      ...valid,
      forwardShortcuts: [forward({ shortcut: 'encdg' }), forward({ shortcut: 'encs', semDespacho: true })],
      uploadShortcuts: [{ shortcut: 'up', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'document:despliq' }],
      documentShortcuts: [{ shortcut: 'despliq', templateId: '1026154', assunto: 'Liquidação', texto: '', nextAction: 'forward:encdg' }],
    })).toContain('cria um ciclo (encdg → up → despliq → encdg)');

    // listChainTargetGroups exclui o próprio atalho, buscas e alvos que criam ciclo.
    const groupsForUpload = chainApi.listChainTargetGroups('upload:up', {
      ...valid,
      forwardShortcuts: [forward({ shortcut: 'encdg', nextAction: 'upload:up' }), forward({ shortcut: 'encs', semDespacho: true })],
      uploadShortcuts: [{ shortcut: 'up', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação' }],
    });
    const forwardGroup = groupsForUpload.find((g) => g.id === 'forward')!;
    expect(forwardGroup.items.map((item) => item.shortLabel)).toEqual(['encs']);

    // Segunda passagem de normalize quebra ciclo persistido de fora e remove referências inválidas.
    const brokenCycle = api.normalize({
      forwardShortcuts: [forward({ shortcut: 'aa', nextAction: 'forward:bb' }), forward({ shortcut: 'bb', nextAction: 'forward:aa' })],
      uploadShortcuts: [{ shortcut: 'up', tipoConferencia: 'Cópia Simples', tipoDocumento: 'Liquidação', assunto: 'Liquidação', nextAction: 'command:condh' }],
      commandNextActions: { condh: 'forward:aa', enc: 'command:ddf055', print: 'command:solrecfin' },
    }) as Preferences & { commandNextActions: Record<string, string> };
    expect((brokenCycle.forwardShortcuts[0] as ForwardShortcut & { nextAction?: string }).nextAction).toBeUndefined();
    expect((brokenCycle.forwardShortcuts[1] as ForwardShortcut & { nextAction?: string }).nextAction).toBe('forward:aa');
    expect((brokenCycle.uploadShortcuts[0] as UploadShortcut & { nextAction?: string }).nextAction).toBeUndefined();
    expect(brokenCycle.commandNextActions).toEqual({ print: 'command:solrecfin' });

    // Remapeamento e dependentes ao renomear/excluir.
    expect(chainApi.findDependentNextActions(valid, 'forward:encdg').map((item) => item.ref)).toEqual(['document:despliq', 'command:printup']);
    const remapped = chainApi.remapNextActionRefs(valid, 'forward:encdg', 'forward:encdir');
    expect((remapped.documentShortcuts[0] as DocumentShortcut & { nextAction?: string }).nextAction).toBe('forward:encdir');
    expect(remapped.commandNextActions.printup).toBe('forward:encdir');
  });
});
