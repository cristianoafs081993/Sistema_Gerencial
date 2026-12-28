// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { LcSavedList } from '@/lib/lcSavedLists';
import type { SuapExtensionLcDocument, SuapExtensionLcStatus } from '@/lib/suapExtensionDispatch';
import type { LCRegistro } from '../lcImportService';
import type { LcGridRow } from '../lcWorkListBuilder';
import { isBolsaProcess, runSuapLcAutoBuild, type SuapLcAutoBuildDeps } from '../suapLcAutoBuildService';

const aluno = (nome: string, matricula: string, cpf: string, banco: string, agencia: string, conta: string) => [
  `${nome} (${matricula})`, 'Curso', 'Técnico em Informática', 'E-mail', 'aluno@escolar.ifrn.edu.br',
  'CPF', cpf, 'Empenho', '2026NE000123', 'Dados bancários', 'Banco', banco, 'Agência', agencia, 'Conta', conta,
].join('\n');

const oficio = (declared: number, alunos: string[]) => [
  `O auxílio por pessoa corresponde a R$ 400,00, relativa à ${declared} (${declared === 2 ? 'duas' : 'três'}) bolsas – TAL`,
  ...alunos,
].join('\n');

const ALUNO_A = aluno('ALUNA FICTICIA UM', '20241031120001', '529.982.247-25', 'Banco do Brasil S.A', '1234', '12345678-9');
const ALUNO_B = aluno('ALUNO FICTICIO DOIS', '20241031120002', '111.444.777-35', 'Nu Pagamentos S.A', '0001', '9876543-2');

const textDoc = (id: string, title: string, text: string): SuapExtensionLcDocument => ({ id, title, type: 'Ofício', kind: 'text', text });

const lcRows: LCRegistro[] = [{
  obListaCredores: '2026LC000001', sequencial: 1, favorecidoDocumento: '52998224725', favorecidoNome: 'ALUNA FICTICIA UM',
  bancoCodigo: '001', bancoNome: 'BB', agenciaCodigo: '1234', agenciaNome: '', contaBancaria: '12345678-9',
}];

function makeDeps(overrides: Partial<SuapLcAutoBuildDeps> = {}) {
  const statuses: SuapExtensionLcStatus[] = [];
  const save = vi.fn(async (input: Parameters<SuapLcAutoBuildDeps['save']>[0]): Promise<LcSavedList<LcGridRow>> => ({
    id: input.id || '11111111-1111-4111-8111-111111111111',
    name: input.name,
    createdAt: '2026-11-12T10:00:00.000Z',
    updatedAt: '2026-11-12T10:00:00.000Z',
    sourcePdfNames: input.sourcePdfNames,
    rows: input.rows,
    suapId: input.suapId || undefined,
    origin: 'extensao',
    extraction: input.extraction || undefined,
  }));
  const deps: SuapLcAutoBuildDeps = {
    requestDocuments: vi.fn(async () => [
      textDoc('1', 'Despacho 526/2026', 'Autorização para liquidação da despesa.'),
      textDoc('2', 'Ofício Nº 156/2026', oficio(2, [ALUNO_A, ALUNO_B])),
    ]),
    extractFromPdf: vi.fn(async () => ({ records: [], warnings: [] })),
    extractWithAi: vi.fn(async () => ({ records: [] })),
    loadLcRows: vi.fn(async () => lcRows),
    findExisting: vi.fn(async () => null),
    save,
    onStatus: (status) => statuses.push(status),
    contaPagadora: '00001',
    now: () => new Date('2026-11-12T10:00:00.000Z'),
    ...overrides,
  };
  return { deps, statuses, save };
}

const info = { suapId: '505643', processNumber: '23035.003293.2026-22', assunto: 'Bolsa TAL 2026 - Outubro.', tipoProcesso: 'Ensino: Pagamento de Bolsa' };

describe('isBolsaProcess', () => {
  it('reconhece bolsa pelo assunto ou pelo tipo do processo', () => {
    expect(isBolsaProcess({ assunto: 'Bolsa TAL 2026 - Outubro.' })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Pagamento', tipoProcesso: 'Ensino: Pagamento de Bolsa' })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Pagamento de bolsistas do PIBIC' })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Liquidação NF 123 - Bolsas térmicas' })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Liquidação de nota fiscal', tipoProcesso: 'Administração: Pagamento' })).toBe(false);
  });

  it('reconhece auxilios estudantis (processos 507441 e 507841)', () => {
    expect(isBolsaProcess({
      tipoProcesso: 'Pagamento de Auxílio-Transporte',
      assunto: 'Pagamento do Programa de Auxílio Transporte referente ao mês de dezembro de 2026.',
    })).toBe(true);
    expect(isBolsaProcess({
      tipoProcesso: 'Auxílio-moradia',
      assunto: 'Pagamento do Programa de Auxílio Moradia referente ao mês de novembro de 2026.',
    })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Auxílio alimentação estudantil' })).toBe(true);
    expect(isBolsaProcess({ assunto: 'Auxílio financeiro a pesquisador', tipoProcesso: 'Pesquisa' })).toBe(false);
  });
});

describe('runSuapLcAutoBuild', () => {
  it('nao faz nada em processo que nao e de bolsa', async () => {
    const { deps } = makeDeps();
    await expect(runSuapLcAutoBuild({ suapId: '1', assunto: 'Nota fiscal' }, deps)).resolves.toBeNull();
    expect(deps.findExisting).not.toHaveBeenCalled();
    expect(deps.requestDocuments).not.toHaveBeenCalled();
  });

  it('monta pelo script no documento com os alunos, sem chamar a IA, e salva vinculada ao processo', async () => {
    const { deps, statuses, save } = makeDeps();
    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.extractWithAi).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    const input = save.mock.calls[0][0];
    expect(input).toMatchObject({
      id: null,
      name: 'Bolsa TAL 2026 - Outubro — 23035.003293.2026-22',
      sourcePdfNames: ['Ofício Nº 156/2026'],
      suapId: '505643',
      processNumber: '23035.003293.2026-22',
      origin: 'extensao',
      extraction: { method: 'script', expected: 2, found: 2, pendencias: 1, documents: [{ id: '2', title: 'Ofício Nº 156/2026', kind: 'text' }] },
    });
    expect(input.rows.map((row) => [row.nome, row.status, row.selectedBanco])).toEqual([
      ['ALUNA FICTICIA UM', 'ok', '001'],
      ['ALUNO FICTICIO DOIS', 'aluno_nao_encontrado', '260'],
    ]);
    expect(statuses.map((status) => status.stage)).toEqual(['collecting', 'reading', 'reading', 'saving', 'ready']);
    expect(result).toMatchObject({ stage: 'ready', listId: '11111111-1111-4111-8111-111111111111', found: 2, pendencias: 1, method: 'script' });
  });

  it('chama a IA quando o script le menos alunos que o total declarado e usa o resultado maior', async () => {
    const { deps, save } = makeDeps({
      requestDocuments: vi.fn(async () => [textDoc('2', 'Ofício', oficio(3, [ALUNO_A, ALUNO_B]))]),
      extractWithAi: vi.fn(async () => ({
        records: [
          { cpf: '529.982.247-25', nome: 'ALUNA FICTICIA UM', banco: '001', agencia: '1234', conta: '12345678-9', sourceFile: 'Ofício', valor: 400 },
          { cpf: '111.444.777-35', nome: 'ALUNO FICTICIO DOIS', banco: '260', agencia: '0001', conta: '9876543-2', sourceFile: 'Ofício', valor: 400 },
          { cpf: '123.456.789-09', nome: 'ALUNO FICTICIO TRES', banco: '104', agencia: '0002', conta: '555-1', sourceFile: 'Ofício', valor: 400 },
        ],
      })),
    });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.extractWithAi).toHaveBeenCalledWith(expect.objectContaining({ expectedCount: 3, processNumber: info.processNumber }));
    const input = save.mock.calls[0][0];
    expect(input.rows).toHaveLength(3);
    expect(input.rows.every((row) => row.ia)).toBe(true);
    expect(input.extraction?.method).toBe('ia');
    expect(result).toMatchObject({ stage: 'ready', method: 'ia', found: 3 });
  });

  it('chama a IA quando o script nao encontra alunos e mantem o aviso se ela falhar', async () => {
    const { deps, save } = makeDeps({
      requestDocuments: vi.fn(async () => [textDoc('9', 'Relação de bolsistas', 'Relação de bolsistas em anexo, total 2 (duas) bolsas.')]),
      extractWithAi: vi.fn(async () => { throw new Error('quota'); }),
    });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.extractWithAi).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stage: 'empty', retryable: true });
    expect(result?.warnings).toEqual(['IA indisponível: quota.']);
  });

  it('mantem a lista ja montada para o processo sem reler documentos', async () => {
    const existing: LcSavedList<LcGridRow> = {
      id: '22222222-2222-4222-8222-222222222222', name: 'Editada', createdAt: '', updatedAt: '', sourcePdfNames: [],
      rows: [{ status: 'ok' } as LcGridRow, { status: 'conta_nao_encontrada' } as LcGridRow],
      suapId: '505643', origin: 'extensao',
      extraction: { method: 'script', documents: [], expected: 2, found: 2, pendencias: 1, warnings: [], builtAt: '' },
    };
    const { deps, save } = makeDeps({ findExisting: vi.fn(async () => existing) });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.requestDocuments).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stage: 'existing', listId: existing.id, found: 2, pendencias: 1, expected: 2 });
  });

  it('remontar substitui as linhas da lista existente mantendo id e nome', async () => {
    const existing = { id: '22222222-2222-4222-8222-222222222222', name: 'Editada', createdAt: '', updatedAt: '', sourcePdfNames: [], rows: [] };
    const { deps, save } = makeDeps({ findExisting: vi.fn(async () => existing) });
    await runSuapLcAutoBuild(info, deps, { force: true });

    expect(save.mock.calls[0][0]).toMatchObject({ id: existing.id, name: 'Editada' });
  });

  it('usa a lista salva por outra aba quando o indice unico recusa a insercao', async () => {
    const concurrent = { id: '33333333-3333-4333-8333-333333333333', name: 'Outra aba', createdAt: '', updatedAt: '', sourcePdfNames: [], rows: [] };
    const findExisting = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(concurrent);
    const { deps } = makeDeps({
      findExisting,
      save: vi.fn(async () => { throw Object.assign(new Error('duplicate key'), { code: '23505' }); }),
    });

    await expect(runSuapLcAutoBuild(info, deps)).resolves.toMatchObject({ stage: 'existing', listId: concurrent.id });
  });

  it('le o texto primeiro e nao abre o PDF anexado quando o oficio ja traz todos os alunos', async () => {
    // Caso real do 505643: a Liquidacao (captura do SIAFI, PDF so de imagem) vinha antes do oficio
    // na leitura e travava a etapa "Lendo 3 documento(s)...".
    const pdf: SuapExtensionLcDocument = { id: '2790848', title: 'Liquidação', type: 'Liquidação', kind: 'pdf', bytes: new ArrayBuffer(8) };
    const { deps, statuses } = makeDeps({
      requestDocuments: vi.fn(async () => [pdf, textDoc('1', 'Despacho 526/2026', 'Autorização.'), textDoc('2', 'Ofício Nº 156/2026', oficio(2, [ALUNO_A, ALUNO_B]))]),
    });

    await expect(runSuapLcAutoBuild(info, deps)).resolves.toMatchObject({ stage: 'ready', found: 2 });
    expect(deps.extractFromPdf).not.toHaveBeenCalled();
    expect(statuses.filter((s) => s.stage === 'reading').map((s) => s.message)).toEqual([
      'Lendo Despacho 526/2026 (1 de 3)...',
      'Lendo Ofício Nº 156/2026 (2 de 3)...',
    ]);
  });

  it('nao trava quando a leitura de um PDF nunca termina e envia o PDF escaneado para a IA', async () => {
    const pdf: SuapExtensionLcDocument = { id: '3', title: 'Relação escaneada', type: 'Planilha', kind: 'pdf', bytes: new ArrayBuffer(8) };
    const stuck: SuapExtensionLcDocument = { id: '4', title: 'PDF que trava', type: 'Anexo', kind: 'pdf', bytes: new ArrayBuffer(8) };
    const { deps, save } = makeDeps({
      pdfReadTimeoutMs: 20,
      requestDocuments: vi.fn(async () => [stuck, pdf]),
      extractFromPdf: vi.fn(async (doc: SuapExtensionLcDocument) => (doc.id === '4'
        ? new Promise<never>(() => undefined)
        : { records: [], warnings: [], imageOnlyPages: 2 })),
      extractWithAi: vi.fn(async () => ({
        records: [
          { cpf: '529.982.247-25', nome: 'ALUNA FICTICIA UM', banco: '001', agencia: '1234', conta: '12345678-9', sourceFile: 'Relação escaneada' },
          { cpf: '111.444.777-35', nome: 'ALUNO FICTICIO DOIS', banco: '260', agencia: '0001', conta: '9876543-2', sourceFile: 'Relação escaneada' },
        ],
      })),
    });

    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.extractWithAi).toHaveBeenCalledWith(expect.objectContaining({ document: pdf }));
    expect(save.mock.calls[0][0].extraction?.warnings).toContain('PDF que trava: leitura do PDF excedeu o tempo limite.');
    expect(result).toMatchObject({ stage: 'ready', method: 'ia', found: 2 });
  });

  it('em auxilio com a lista na planilha anexa, envia a planilha (nao o despacho) para a IA quando o script nao le', async () => {
    // Estrutura dos processos 507441/507841: oficios sem alunos ("conforme planilha em anexo") e a
    // "Folha de pagamento" como PDF digitalizado.
    const planilha: SuapExtensionLcDocument = { id: '2801740', title: 'Folha de pagamento do Auxílio Transporte. Dezembro de 2026', type: 'Planilha', kind: 'pdf', bytes: new ArrayBuffer(8) };
    const { deps } = makeDeps({
      requestDocuments: vi.fn(async () => [
        textDoc('1176001', 'Despacho 558/2026', 'Ao setor de contabilidade para liquidação.'),
        planilha,
        textDoc('1175931', 'Ofício Nº 94/2026', 'Solicito o pagamento do Programa de Auxílio Transporte aos estudantes contemplados, conforme detalhamento na planilha em anexo.'),
      ]),
      extractFromPdf: vi.fn(async () => ({ records: [], warnings: [] })),
      extractWithAi: vi.fn(async () => ({
        records: [
          { cpf: '529.982.247-25', nome: 'ALUNA FICTICIA UM', banco: '001', agencia: '1234', conta: '12345678-9', sourceFile: planilha.title, valor: 150 },
          { cpf: '111.444.777-35', nome: 'ALUNO FICTICIO DOIS', banco: '260', agencia: '0001', conta: '9876543-2', sourceFile: planilha.title, valor: 150 },
        ],
      })),
    });

    const result = await runSuapLcAutoBuild({ suapId: '507441', processNumber: '23035.003398.2026-81', tipoProcesso: 'Pagamento de Auxílio-Transporte', assunto: 'Pagamento do Programa de Auxílio Transporte' }, deps);

    expect(deps.extractFromPdf).toHaveBeenCalledWith(planilha);
    expect(deps.extractWithAi).toHaveBeenCalledWith(expect.objectContaining({ document: planilha }));
    expect(result).toMatchObject({ stage: 'ready', method: 'ia', found: 2 });
  });

  // Processo 507612: o servidor informou a matricula do aluno no lugar do CPF.
  const requerimentoComMatricula = textDoc('7', 'Requerimento de pagamento de bolsa', [
    'Interessada: PROFESSORA FICTICIA ORIENTADORA',
    aluno('ALUNA FICTICIA BOLSISTA', '20251030480001', '20251030480001', 'CAIXA', '0805', '00011969-3'),
  ].join('\n'));

  it('com apenas um estudante, nao monta nem salva lista e devolve o beneficiario apos resolver a matricula', async () => {
    const resolveMatriculas = vi.fn(async () => new Map([['20251030480001', { cpf: '529.982.247-25', nome: 'Aluna Ficticia Bolsista Oficial' }]]));
    const { deps, save } = makeDeps({ requestDocuments: vi.fn(async () => [requerimentoComMatricula]), resolveMatriculas });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(resolveMatriculas).toHaveBeenCalledWith(['20251030480001']);
    expect(deps.extractWithAi).not.toHaveBeenCalled();
    expect(deps.loadLcRows).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      stage: 'single',
      found: 1,
      beneficiario: { nome: 'Aluna Ficticia Bolsista Oficial', cpf: '529.982.247-25' },
    });
    expect(result?.listId).toBeUndefined();
    expect(result?.warnings).toContain('1 aluno(s) identificado(s) pela matrícula: CPF obtido do cadastro do aluno no SUAP.');
  });

  it('com apenas um estudante sem CPF encontrado no SUAP, nao salva lista e mantem o aviso no status single', async () => {
    const resolveMatriculas = vi.fn(async () => new Map());
    const { deps, save } = makeDeps({ requestDocuments: vi.fn(async () => [requerimentoComMatricula]), resolveMatriculas });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(save).not.toHaveBeenCalled();
    expect(result?.warnings?.some((warning) => warning.includes('matrícula 20251030480001'))).toBe(true);
    expect(result).toMatchObject({
      stage: 'single',
      found: 1,
      beneficiario: { nome: 'ALUNA FICTICIA BOLSISTA', cpf: '' },
    });
    expect(result?.listId).toBeUndefined();
  });

  it('lista existente antiga com apenas 1 aluno e tratada como single sem expor listId', async () => {
    const existing: LcSavedList<LcGridRow> = {
      id: '44444444-4444-4444-8444-444444444444', name: 'Bolsa unica', createdAt: '', updatedAt: '', sourcePdfNames: [],
      rows: [{ nome: 'MARINA SANTANA', cpf: '11625549407', status: 'aluno_nao_encontrado' } as LcGridRow],
      suapId: '505643', origin: 'extensao',
      extraction: { method: 'ia', documents: [], found: 1, pendencias: 1, warnings: [], builtAt: '' },
    };
    const { deps, save } = makeDeps({ findExisting: vi.fn(async () => existing) });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(deps.requestDocuments).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      stage: 'single',
      found: 1,
      beneficiario: { nome: 'MARINA SANTANA', cpf: '116.255.494-07' },
    });
    expect(result?.listId).toBeUndefined();
  });

  it('mantem a montagem da lista quando apenas 1 aluno foi extraido mas o documento declara 2 ou mais bolsas', async () => {
    const { deps, save } = makeDeps({
      requestDocuments: vi.fn(async () => [textDoc('2', 'Ofício', oficio(2, [ALUNO_A]))]),
      extractWithAi: vi.fn(async () => ({ records: [] })),
    });
    const result = await runSuapLcAutoBuild(info, deps);

    expect(save).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ stage: 'ready', found: 1, expected: 2 });
    expect(result?.beneficiario).toBeUndefined();
  });

  it('nao informa beneficiario quando a lista tem varios alunos', async () => {
    const { deps } = makeDeps();
    const result = await runSuapLcAutoBuild(info, deps);
    expect(result?.beneficiario).toBeUndefined();
  });

  it('informa erro quando a extensao nao entrega os documentos', async () => {
    const { deps } = makeDeps({ requestDocuments: vi.fn(async () => { throw new Error('A extensão não enviou os documentos do processo.'); }) });
    await expect(runSuapLcAutoBuild(info, deps)).resolves.toMatchObject({ stage: 'error', retryable: true, message: 'A extensão não enviou os documentos do processo.' });
  });
});
