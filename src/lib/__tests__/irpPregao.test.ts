import { describe, expect, it } from 'vitest';

import { getPregaoNome, getPregaoPncpUrl, getPregaoSituacao, type IrpPregao } from '@/lib/irpPregao';
import { idCompraDaIrp, montarPregao } from '../../../supabase/functions/_shared/irp_pregao';

const compra = (extra = {}) => ({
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
const pregao = (extra: Partial<IrpPregao> = {}): IrpPregao => ({
  irpKey: 'k', numero: '131/2026', publicado: true, modalidade: 'Pregão - Eletrônico', numeroControlePncp: null, processo: null,
  objeto: null, situacaoCompra: 'Divulgada no PNCP', valorEstimado: null, valorHomologado: null, dataPublicacao: null,
  dataAberturaPropostas: '2026-09-14T08:00:00', dataEncerramentoPropostas: '2026-09-29T09:00:00', totalItens: 3,
  itensHomologados: 0, itensDesertos: 0, itensFracassados: 0, itensCancelados: 0, verificadoEm: null, ...extra,
});

describe('pregão gerado pela IRP', () => {
  it('calcula o idCompra com o número da IRP e a modalidade', () => {
    expect(idCompraDaIrp('070008', 2026, 131, 'Pregão')).toBe('07000805001312026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Concorrência')).toBe('07000803000012026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Dispensa de licitação')).toBe('07000806000012026');
    expect(idCompraDaIrp('070008', 2026, 1, 'Inexigibilidade de licitação')).toBe('07000807000012026');
  });

  it('conta cada item uma vez, com a situação mais recente', () => {
    const linhas = [
      item(2, '5', 'Fracassado', '2026-12-01T10:00:00'),
      item(1, '2', 'Homologado', '2026-12-03T15:31:53', { nomeFornecedor: 'DESK CLEAR', valorUnitarioResultado: 4.45 }),
      item(1, '1', 'Em andamento', '2026-09-14T04:01:31'),
    ];
    const row = montarPregao([compra()], linhas);
    expect(row).toMatchObject({ publicado: true, total_itens: 2, itens_homologados: 1, itens_fracassados: 1, encerrado: true });
    expect(row.itens[0]).toMatchObject({ numero: 1, situacao: 'Homologado', fornecedor: 'DESK CLEAR', valorUnitarioHomologado: 4.45 });
    expect(montarPregao([compra()], [item(1, '1', 'Em andamento', 'x')]).encerrado).toBe(false);
    expect(montarPregao([compra({ situacaoCompraNomePncp: 'Revogada' })], []).encerrado).toBe(true);
    expect(montarPregao([], [])).toMatchObject({ publicado: false, encerrado: false, total_itens: 0 });
  });

  it('traduz a situação do pregão', () => {
    const em = (iso: string) => Date.parse(iso);
    expect(getPregaoSituacao(pregao({ publicado: false })).label).toBe('Não publicado');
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

  it('monta o nome e o link do PNCP', () => {
    expect(getPregaoNome({ modalidade: 'Pregão - Eletrônico' })).toBe('Pregão');
    expect(getPregaoNome({ modalidade: null }, 'Dispensa de licitação')).toBe('Dispensa');
    expect(getPregaoPncpUrl('05792645000128-1-000067/2026')).toBe('https://pncp.gov.br/app/editais/05792645000128/2026/67');
    expect(getPregaoPncpUrl(null)).toBeNull();
  });
});
