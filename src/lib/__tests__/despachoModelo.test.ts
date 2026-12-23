import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import { buildDespachoLiquidacaoHtml, type ResolvedDocumentContext } from '@/lib/documentGeneration';
import {
  DESPACHO_FINALIDADES,
  DESPACHO_TEMPLATE_DEFAULTS,
  despachoTemplateText,
  renderDespachoTemplate,
} from '@/lib/despachoModelo';
import { sanitizeDespachoModelo } from '@/lib/suapExtensionDispatch';
import { buildManualDespachoHtml, createStandaloneManualDespachoFields } from '@/lib/suapDispatchGeneration';
import { extensionFixturePath } from '@/test/extensionFixtures';

type ExtensionPreferences = {
  DESPACHO_MODELOS: Array<{ id: string; label: string }>;
  defaultDespachoTemplate: (finalidade: string) => Record<string, string>;
  despachoModelo: (raw: unknown) => unknown;
};

const context: ResolvedDocumentContext = {
  documentType: 'despacho-liquidacao',
  candidateId: 'ctx-1',
  title: 'DH 123',
  subtitle: 'Teste',
  processo: '23035.000123/2026-11',
  favorecido: 'Empresa Teste Ltda',
  documentoFavorecido: '12345678000190',
  tipoPessoa: 'PJ',
  empenho: '2026NE000123',
  valor: 15234.56,
  objeto: 'manutencao predial',
  fields: [],
  missingRequiredFields: [],
  warnings: [],
  matchedFrom: ['Documentos habeis'],
};

let extension: ExtensionPreferences;

beforeAll(() => {
  window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  extension = (globalThis as unknown as { SiagesUserPreferences: ExtensionPreferences }).SiagesUserPreferences;
});

describe('modelos do despacho de liquidação', () => {
  it('troca variáveis, some com trechos opcionais vazios e marca o que falta', () => {
    const html = renderDespachoTemplate(
      'Ao Campus {campus}: pague {favorecido}[[, contrato {contrato}]][[ (Processo nº {processo})]], **AUTORIZO** {valor} <script>.\nFim {desconhecida}',
      { campus: 'Mossoró', favorecido: 'ANA & CIA', processo: '23035.1', valor: '' },
    );
    expect(html).toBe('Ao <i>Campus</i> Mossoró: pague <b>ANA &amp; CIA</b> (Processo nº <b>23035.1</b>), <b>AUTORIZO</b> <b>[valor da liquidação]</b> &lt;script&gt;.<br>Fim {desconhecida}');
  });

  it('usa o modelo personalizado da finalidade e mantém o texto atual nas demais', () => {
    const modelo = {
      campus: 'Mossoró',
      fecho: 'Respeitosamente,',
      modelos: { servico: { corpo: 'Pague-se a {favorecido} o valor de {valor} pelo empenho {empenho}[[ (contrato {contrato})]].', assunto: 'Liquidação de {objeto}' } },
    };
    const servico = buildDespachoLiquidacaoHtml(context, modelo);
    expect(servico).toContain('Pague-se a <b>EMPRESA TESTE LTDA</b> o valor de <b>R$');
    expect(servico).toContain('pelo empenho <b>2026NE000123</b>.');
    expect(servico).toContain('Assunto: Liquidação de <b>manutencao predial</b>');
    // Texto comum do formato anterior continua valendo onde a finalidade não mudou.
    expect(servico).toContain('<div style="margin-top: 40px;">Respeitosamente,</div>');
    expect(servico).toContain('À Coordenação de Finanças e Contratos do <i>Campus</i> Mossoró');

    const aquisicao = buildDespachoLiquidacaoHtml({ ...context, objeto: 'aquisicao de material de expediente' }, modelo);
    expect(aquisicao).toContain('Considerando a regularidade');
    expect(aquisicao).not.toContain('Pague-se');
  });

  it('aplica o modelo personalizado no despacho manual, inclusive de auxílios', () => {
    const fields = { ...createStandaloneManualDespachoFields(), finalidade: 'pafe' as const, valor: '400,00', empenho: '2026ne000010' };
    const html = buildManualDespachoHtml(fields, {
      modelos: { pafe: { corpo: 'PAFE: {valor} no empenho {empenho}[[ do processo {processo}]].', encaminhamento: 'Encaminhe-se à DIAE.' } },
    });
    expect(html).toContain('PAFE: <b>400,00</b> no empenho <b>2026NE000010</b>.');
    expect(html).toContain('Encaminhe-se à DIAE.');
    expect(html).not.toContain('do processo');
  });

  it('texto único substitui corpo, encaminhamento e fecho, com um bloco por parágrafo', () => {
    const texto = 'Pague-se {valor}.\n\n[[Edital {edital}.]]\n\nÀ DG.\nCumpra-se.\n\nRespeitosamente,';
    const modelo = sanitizeDespachoModelo({ modelos: { servico: { texto }, pafe: { texto } } });
    const doProcesso = buildDespachoLiquidacaoHtml(context, modelo);
    const manual = buildManualDespachoHtml({ ...createStandaloneManualDespachoFields(), finalidade: 'pafe' as const, valor: '400,00' }, modelo);
    for (const html of [doProcesso, manual]) {
      expect(html).toContain('margin-bottom: 25px;">Pague-se <b>');
      expect(html).toContain('<div style="margin-top: 25px;">À DG.<br>Cumpra-se.</div><div style="margin-top: 40px;">Respeitosamente,</div>');
      expect(html).not.toContain('Edital');
      expect(html).not.toContain('Atenciosamente');
      expect(html).not.toContain('Na sequ');
    }
  });

  it('recebe da extensão só finalidades e campos conhecidos', () => {
    expect(sanitizeDespachoModelo({
      fecho: ' Respeitosamente, ',
      modelos: {
        pafe: { corpo: '  Texto {valor} ', extra: 'x', fecho: 7 },
        inexistente: { corpo: 'x' },
        servico: { corpo: 'y'.repeat(2500) },
        projeto: 'texto solto',
      },
    })).toEqual({
      fecho: 'Respeitosamente,',
      modelos: { pafe: { corpo: 'Texto {valor}' }, servico: { corpo: 'y'.repeat(2000) } },
    });
    expect(despachoTemplateText({ fecho: 'Comum' }, 'pafe', 'fecho')).toBe('Comum');
    expect(despachoTemplateText({ fecho: 'Comum' }, 'pafe', 'corpo')).toBeUndefined();
  });

  it('mostra no popup o mesmo texto padrão que o SIAGES usa', () => {
    expect(extension.DESPACHO_MODELOS.map((modelo) => modelo.id)).toEqual([...DESPACHO_FINALIDADES]);
    for (const finalidade of DESPACHO_FINALIDADES) {
      expect(extension.defaultDespachoTemplate(finalidade)).toEqual(DESPACHO_TEMPLATE_DEFAULTS[finalidade]);
    }
  });

  it('o padrão renderizado reproduz o despacho atual de serviço, aquisição e bolsas', () => {
    const texto = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.replace(/\s+/g, ' ').trim();
    const cases: Array<[typeof DESPACHO_FINALIDADES[number], ResolvedDocumentContext]> = [
      ['servico', { ...context, contrato: undefined }],
      ['servico', { ...context, contrato: '12/2026' }],
      ['aquisicao', { ...context, objeto: 'aquisicao de material de expediente' }],
      ['projeto', { ...context, tipoPessoa: 'PF', favorecido: 'Maria Silva', objeto: 'bolsa de pesquisa', projeto: 'Robótica Educacional', edital: '01/2026' }],
      ['bolsa-sem-projeto', { ...context, tipoPessoa: 'PF', favorecido: 'Maria Silva', objeto: 'bolsa de monitoria' }],
    ];
    for (const [finalidade, item] of cases) {
      const atual = buildDespachoLiquidacaoHtml(item);
      // Espaço no fim força o caminho do modelo, com o mesmo texto padrão.
      const peloModelo = buildDespachoLiquidacaoHtml(item, { modelos: { [finalidade]: { corpo: `${DESPACHO_TEMPLATE_DEFAULTS[finalidade].corpo} ` } } });
      expect(texto(peloModelo), finalidade).toBe(texto(atual));
    }
  });
});

describe('despacho de liquidação como etapa de fluxo da extensão', () => {
  it('modelo fixado pelo fluxo troca o texto do inferido pelo padrão do modelo escolhido', () => {
    const inferido = buildDespachoLiquidacaoHtml(context, { campus: 'Mossoró' });
    expect(inferido).toContain('presta&ccedil;&atilde;o de servi&ccedil;os');
    const forcado = buildDespachoLiquidacaoHtml(context, { campus: 'Mossoró' }, 'aquisicao');
    expect(forcado).toContain('fornecimento de');
    expect(forcado).not.toContain('presta&ccedil;&atilde;o de servi&ccedil;os');
  });

  it('aceita só a ação válida vinda da extensão (modelo, documento, campos e próxima etapa)', async () => {
    const { sanitizeDespachoAcao } = await import('@/lib/suapExtensionDispatch');
    expect(sanitizeDespachoAcao({ finalidade: 'invalida' })).toBeUndefined();
    expect(sanitizeDespachoAcao({
      finalidade: 'servico', templateId: '12a', campos: [{ name: 'tipo', value: '10', label: 'Tipo' }, { name: 'bad name', value: '1' }], flowToken: { v: 1, next: 'forward:encdg' },
    })).toEqual({ finalidade: 'servico', campos: [{ name: 'tipo', value: '10', label: 'Tipo' }], flowToken: { v: 1, next: 'forward:encdg' } });
  });

  it('a clonagem usa o documento modelo do SUAP, os campos e leva a próxima etapa do fluxo', async () => {
    const { buildSuapCloneUrl, parseSuapClonePayloadFromFragment } = await import('@/lib/suapCloneAutomation');
    const html = '<div>Assunto: Autorização para a Liquidação da Despesa</div><div>Texto</div>';
    const url = buildSuapCloneUrl({ documentType: 'despacho', html, templateId: '777', fields: [{ name: 'tipo', value: '10' }], flowToken: { v: 1, next: 'forward:encdg' } });
    expect(url.startsWith('https://suap.ifrn.edu.br/documento_eletronico/clonar_documento/777/#')).toBe(true);
    const hash = url.split('#')[1];
    expect(new URLSearchParams(hash).get('siagesFlow')).toBe(JSON.stringify({ v: 1, next: 'forward:encdg' }));
    expect(JSON.parse(new URLSearchParams(hash).get('siagesClone')!).fields).toEqual([{ name: 'tipo', value: '10' }]);
    expect(parseSuapClonePayloadFromFragment(hash)?.subject).toContain('Liquidação');
  });

  it('a extensão oferece os 7 despachos na biblioteca de fluxos e guarda o documento modelo de cada um', () => {
    const api = (globalThis as unknown as {
      SiagesUserPreferences: { normalize: (raw: unknown) => { despachoDocumentos: Record<string, unknown> } };
      SiagesFlows: { listLibrary: (prefs: unknown) => Array<{ id: string; items: Array<{ ref: string }> }>; validateFlow: (flow: unknown, prefs: unknown) => unknown[]; normalizeFlow: (raw: unknown) => unknown };
    });
    const prefs = api.SiagesUserPreferences.normalize({ despachoDocumentos: { servico: { templateId: '777', campos: [{ name: 'tipo', value: '10', text: 'Despacho' }] }, bogus: { templateId: '1' } } });
    expect(prefs.despachoDocumentos).toEqual({ servico: { templateId: '777', campos: [{ name: 'tipo', label: 'tipo', value: '10', text: 'Despacho' }] } });
    const docs = api.SiagesFlows.listLibrary(prefs).find((group) => group.id === 'doc')!.items.map((item) => item.ref);
    expect(docs).toEqual(['grupo:despachosdel', 'despacho:servico', 'despacho:aquisicao', 'despacho:projeto', 'despacho:bolsa', 'despacho:transporte', 'despacho:pafe', 'despacho:moradia']);
    const flow = api.SiagesFlows.normalizeFlow({ id: 'liq', nome: 'Liquidação', gatilho: 'liqf', etapas: ['despacho:servico'], ativo: true });
    expect(api.SiagesFlows.validateFlow(flow, prefs)).toEqual([]);
  });

  it('grupos de documentos do servidor viram etapas da biblioteca de fluxos', () => {
    const api = (globalThis as unknown as {
      SiagesUserPreferences: { normalize: (raw: unknown) => { documentGroups?: Array<{ id: string; nome: string; membros: string[] }> } };
      SiagesFlows: { listLibrary: (prefs: unknown) => Array<{ id: string; items: Array<{ ref: string; title: string }> }>; validateFlow: (flow: unknown, prefs: unknown) => unknown[]; normalizeFlow: (raw: unknown) => unknown };
    });
    const prefs = api.SiagesUserPreferences.normalize({
      documentShortcuts: [{ shortcut: 'despliq', title: 'Despacho', templateId: '1', assunto: 'A' }],
      documentGroups: [
        { nome: 'Despachos de liquidação', membros: ['despacho:servico', 'despacho:aquisicao', 'despacho:inexistente', 'despacho:servico'] },
        { nome: 'Ofícios e despachos', membros: ['document:despliq', 'document:sumiu', 'despacho:pafe'] },
        { nome: 'Vazio', membros: ['document:sumiu'] },
        { nome: 'Despachos de liquidação', membros: ['despacho:pafe'] },
      ],
    });
    expect(prefs.documentGroups).toEqual([
      { id: 'despachosdel', nome: 'Despachos de liquidação', membros: ['despacho:servico', 'despacho:aquisicao'] },
      { id: 'oficiosedesp', nome: 'Ofícios e despachos', membros: ['document:despliq', 'despacho:pafe'] },
      { id: 'despachosdelb', nome: 'Despachos de liquidação', membros: ['despacho:pafe'] },
    ]);
    const doc = api.SiagesFlows.listLibrary(prefs).find((group) => group.id === 'doc')!.items;
    expect(doc.slice(1, 4).map((item) => [item.ref, item.title])).toEqual([
      ['grupo:despachosdel', 'Grupo: Despachos de liquidação'],
      ['grupo:oficiosedesp', 'Grupo: Ofícios e despachos'],
      ['grupo:despachosdelb', 'Grupo: Despachos de liquidação'],
    ]);
    const flow = api.SiagesFlows.normalizeFlow({ id: 'liqg', nome: 'Liquidação (grupo)', gatilho: 'liqg', etapas: ['grupo:despachosdel', 'command:enc'], ativo: true });
    expect(api.SiagesFlows.validateFlow(flow, prefs)).toEqual([]);
    expect(api.SiagesFlows.validateFlow({ ...(flow as object), etapas: ['grupo:naoexiste'] }, prefs)).not.toEqual([]);
  });

  it('os despachos de liquidação começam num grupo comum, que o servidor muda ou exclui', () => {
    type Group = { id: string; nome: string; membros: string[] };
    const { normalize } = (globalThis as unknown as { SiagesUserPreferences: { normalize: (raw: unknown) => { version: number; documentGroups: Group[] } } }).SiagesUserPreferences;
    const todos = ['servico', 'aquisicao', 'projeto', 'bolsa', 'transporte', 'pafe', 'moradia'].map((code) => `despacho:${code}`);
    const inicial = { id: 'despachosdel', nome: 'Despachos de liquidação', membros: todos };
    expect(normalize(null).documentGroups).toEqual([inicial]);
    // Quem vem da versão 2 ganha o grupo ao lado dos seus, sem repetir um que já reúna todos.
    const oficios = { id: 'oficios', nome: 'Ofícios', membros: ['despacho:pafe'] };
    expect(normalize({ version: 2 }).documentGroups).toEqual([inicial]);
    expect(normalize({ version: 2, documentGroups: [oficios] }).documentGroups).toEqual([oficios, inicial]);
    const meu = { id: 'liquida', nome: 'Liquidação', membros: [...todos].reverse() };
    expect(normalize({ version: 2, documentGroups: [meu] }).documentGroups).toEqual([meu]);
    // Depois de gravado, renomear, tirar documentos ou excluir vale: o grupo não volta sozinho.
    const { version } = normalize(null);
    const mudado = { ...inicial, nome: 'Liquidação', membros: ['despacho:servico'] };
    expect(normalize({ version, documentGroups: [mudado] }).documentGroups).toEqual([mudado]);
    expect(normalize(normalize({ version, documentGroups: [] })).documentGroups).toEqual([]);
  });

  it('etapa de grupo: aceita a ação sem modelo fixo e a clonagem usa o documento modelo da finalidade escolhida', async () => {
    const { sanitizeDespachoAcao, despachoAcaoDocumento } = await import('@/lib/suapExtensionDispatch');
    const acao = sanitizeDespachoAcao({
      grupo: true,
      documentos: { servico: { templateId: '777', campos: [{ name: 'tipo', value: '10' }] }, aquisicao: { templateId: '888' }, invalida: { templateId: '1' }, bolsa: { templateId: 'x' } },
      flowToken: { v: 1, next: 'command:enc' },
    });
    expect(acao).toEqual({
      grupo: true,
      documentos: { servico: { templateId: '777', campos: [{ name: 'tipo', value: '10' }] }, aquisicao: { templateId: '888' } },
      flowToken: { v: 1, next: 'command:enc' },
    });
    expect(despachoAcaoDocumento(acao, 'aquisicao')).toEqual({ templateId: '888' });
    expect(despachoAcaoDocumento(acao, 'pafe')).toEqual({});
    expect(despachoAcaoDocumento({ finalidade: 'servico', templateId: '5' }, 'aquisicao')).toEqual({ templateId: '5', campos: undefined });
    expect(sanitizeDespachoAcao({ grupo: 'sim' })).toBeUndefined();
  });
});
