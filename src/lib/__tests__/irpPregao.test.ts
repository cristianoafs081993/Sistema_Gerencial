import { describe, expect, it } from 'vitest';

import { getNumeroDaCompra, getPregaoLink, getPregaoNome, getPregaoPncpUrl, getPregaoSituacao, mereceAcompanhamento, type IrpPregao } from '@/lib/irpPregao';
import { idCompraDaIrp, ligarPorNumero, ligarPorProcesso, montarPregao, precisaProcurarPorProcesso } from '../../../supabase/functions/_shared/irp_pregao';

const compra = (extra = {}) => ({
  idCompra: '07000805001312026',
  modalidadeNome: 'Pregão - Eletrônico', numeroControlePNCP: '05792645000128-1-000067/2026', processo: '6422/2026',
  objetoCompra: 'Copa e cozinha', situacaoCompraNomePncp: 'Divulgada no PNCP', valorTotalEstimado: 164847.03,
  valorTotalHomologado: 93781.2, dataPublicacaoPncp: '2026-09-14T04:00:15', dataAtualizacaoPncp: '2026-09-14T04:00:15',
  dataAberturaPropostaPncp: '2026-09-14T08:00:00', dataEncerramentoPropostaPncp: '2026-09-29T09:00:00', contratacaoExcluida: false,
  ...extra,
});
const item = (numeroItemCompra: number, situacaoCompraItem: string, situacaoCompraItemNome: string, dataAtualizacaoPncp: string, extra = {}) => ({
  numeroItemCompra, situacaoCompraItem, situacaoCompraItemNome, dataAtualizacaoPncp, descricaoResumida: 'Copo', quantidade: 160,
  valorUnitarioEstimado: 5.54, orcamentoSigiloso: false, ...extra,
});
const ligada = (extra = {}) => ligarPorNumero([compra(extra)], '6422/2026')!;
const pregao = (extra: Partial<IrpPregao> = {}): IrpPregao => ({
  irpKey: 'k', numero: '131/2026', ligacao: 'numero-e-processo', processoIrp: null, publicado: true, modalidade: 'Pregão - Eletrônico', numeroControlePncp: null, processo: null,
  objeto: null, situacaoCompra: 'Divulgada no PNCP', valorEstimado: null, valorHomologado: null, dataPublicacao: null,
  dataAberturaPropostas: '2026-09-14T08:00:00', dataEncerramentoPropostas: '2026-09-29T09:00:00', totalItens: 3,
  itensHomologados: 0, itensDesertos: 0, itensFracassados: 0, itensCancelados: 0, verificadoEm: null, ...extra,
});

describe('período "Em acompanhamento"', () => {
  const hoje = Date.parse('2027-01-01T12:00:00-03:00');
  const finalizada = { anoIrp: 2026, situacao: 'Finalizada' };
  const merece = (irp: { anoIrp: number; situacao: string }, p?: IrpPregao) => mereceAcompanhamento(irp, p, hoje);

  it('a virada do ano não tira IRP aberta nem pregão sem resultado', () => {
    expect(merece({ anoIrp: 2025, situacao: 'Aberta' })).toBe(true);
    expect(merece(finalizada)).toBe(true);
    expect(merece(finalizada, pregao({ publicado: false }))).toBe(true);
    expect(merece(finalizada, pregao({ itensHomologados: 1 }))).toBe(true);
    expect(merece({ anoIrp: 2025, situacao: 'Finalizada' })).toBe(false);
  });

  it('o resultado continua à vista por um tempo e depois sai', () => {
    const recente = pregao({ itensHomologados: 3, dataEncerramentoPropostas: '2026-11-20T09:00:00' });
    const antigo = pregao({ itensHomologados: 3, dataEncerramentoPropostas: '2026-03-20T09:00:00' });
    expect(merece(finalizada, recente)).toBe(true);
    expect(merece(finalizada, antigo)).toBe(false);
    expect(merece(finalizada, pregao({ situacaoCompra: 'Revogada', dataEncerramentoPropostas: null, dataPublicacao: '2026-03-20T09:00:00' }))).toBe(false);
  });
});

it('o pregão com ligação confirmada, do IFRN ou de outro órgão, tem link para a tela de Pregões', () => {
  const ifrn = { irpKey: '154840-2026-5', numeroControlePncp: '10877412000168-1-000313/2026' };
  expect(getPregaoLink(pregao(ifrn))).toBe('/licitacoes-pregoes?pncp=10877412000168-1-000313%2F2026');
  expect(getPregaoLink(pregao({ irpKey: '070008-2026-131', numeroControlePncp: '05792645000128-1-000067/2026' })))
    .toBe('/licitacoes-pregoes?pncp=05792645000128-1-000067%2F2026');
  expect(getPregaoLink(pregao({ ...ifrn, ligacao: 'numero' }))).toBeNull();
  expect(getPregaoLink(pregao({ ...ifrn, modalidade: 'Dispensa' }))).toBeNull();
  expect(getPregaoLink(pregao({ ...ifrn, publicado: false }))).toBeNull();
  expect(getPregaoLink(undefined)).toBeNull();
});

describe('pregão gerado pela IRP', () => {
  it('calcula o idCompra com o número da IRP e a modalidade', () => {
    expect(idCompraDaIrp('070008', 2026, 131, 'Pregão')).toBe('07000805001312026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Concorrência')).toBe('07000803000012026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Dispensa de licitação')).toBe('07000806000012026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Inexigibilidade de licitação')).toBe('07000807000012026');
  });

  it('confirma pelo processo e procura por ele quando o número não serve', () => {
    expect(ligarPorNumero([compra()], '06422/2026')?.ligacao).toBe('numero-e-processo');
    expect(ligarPorNumero([compra()], '999/2025')?.ligacao).toBe('numero');
    expect(ligarPorNumero([], '6422/2026')).toBeNull();
    expect(precisaProcurarPorProcesso(null)).toBe(true);
    expect(precisaProcurarPorProcesso(ligada())).toBe(false);
    expect(precisaProcurarPorProcesso(ligada({ situacaoCompraNomePncp: 'Revogada' }))).toBe(true);

    const daUasg = [
      compra({ idCompra: 'outro', processo: '7777/2026', dataPublicacaoPncp: '2026-12-01' }),
      compra({ idCompra: 'revogada', situacaoCompraNomePncp: 'Revogada', dataPublicacaoPncp: '2026-11-01' }),
      compra({ idCompra: 'refeita', processo: '06422/2026', dataPublicacaoPncp: '2026-10-01' }),
    ];
    expect(ligarPorProcesso(daUasg, '6422/2026')).toMatchObject({ ligacao: 'processo', compra: { idCompra: 'refeita' } });
    expect(ligarPorProcesso(daUasg, '12')).toBeNull();
    expect(ligarPorProcesso([compra({ processo: '12' })], '12')).toBeNull();
  });

  it('conta cada item uma vez, com a situação mais recente', () => {
    const linhas = [
      item(2, '5', 'Fracassado', '2026-12-01T10:00:00'),
      item(1, '2', 'Homologado', '2026-12-03T15:31:53', {
        nomeFornecedor: 'DESK CLEAR', codFornecedor: '49695571000187', unidadeMedida: 'Unidade',
        quantidadeResultado: 160, valorUnitarioResultado: 4.45, valorTotalResultado: 712,
      }),
      item(1, '1', 'Em andamento', '2026-09-14T04:01:31'),
    ];
    const row = montarPregao(ligada(), linhas);
    expect(row).toMatchObject({ publicado: true, total_itens: 2, itens_homologados: 1, itens_fracassados: 1, encerrado: true });
    expect(row.itens[0]).toMatchObject({ numero: 1, situacao: 'Homologado', fornecedor: 'DESK CLEAR', valorUnitarioHomologado: 4.45, fornecedorNi: '49695571000187', unidade: 'Unidade', valorTotalHomologado: 712 });
    expect(montarPregao(ligada(), [item(1, '1', 'Em andamento', 'x')]).encerrado).toBe(false);
    expect(montarPregao(ligada({ situacaoCompraNomePncp: 'Revogada' }), []).encerrado).toBe(true);
  });

  it('traduz a situação do pregão', () => {
    const em = (iso: string) => Date.parse(iso);
    expect(getPregaoSituacao(pregao({ publicado: false })).label).toBe('Ainda não localizado');
    expect(getPregaoSituacao(pregao({ situacaoCompra: 'Revogada' })).label).toBe('Revogado');
    expect(getPregaoSituacao(pregao({ situacaoCompra: 'Suspensa' })).label).toBe('Suspenso');
    // 08:59 e 09:01 no horário de Brasília
    expect(getPregaoSituacao(pregao(), em('2026-09-29T11:59:00Z')).label).toBe('Recebendo propostas');
    expect(getPregaoSituacao(pregao(), em('2026-09-29T12:01:00Z')).label).toBe('Em andamento');
    expect(getPregaoSituacao(pregao({ itensHomologados: 1 })).label).toBe('Em andamento: 1 de 3 itens homologados');
    expect(getPregaoSituacao(pregao({ itensHomologados: 3 })).label).toBe('Homologado');
    expect(getPregaoSituacao(pregao({ itensHomologados: 2, itensFracassados: 1 })).label).toBe('Homologado: 2 de 3 itens');
    expect(getPregaoSituacao(pregao({ itensDesertos: 3 })).label).toBe('Deserto');
    expect(getPregaoSituacao(pregao({ itensDesertos: 1, itensFracassados: 2 })).label).toBe('Sem vencedor');
  });

  it('monta o número, o nome e o link do PNCP', () => {
    expect(getNumeroDaCompra('07000805001312026')).toBe('131/2026');
    expect(getNumeroDaCompra(null)).toBeNull();
    expect(getPregaoNome({ modalidade: 'Pregão - Eletrônico' })).toBe('Pregão');
    expect(getPregaoNome({ modalidade: null }, 'Dispensa de licitação')).toBe('Dispensa');
    expect(getPregaoPncpUrl('05792645000128-1-000067/2026')).toBe('https://pncp.gov.br/app/editais/05792645000128/2026/67');
    expect(getPregaoPncpUrl(null)).toBeNull();
  });
});
