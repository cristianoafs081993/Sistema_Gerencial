// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  agruparParcelasDoProjeto,
  agruparParcelasEmLotes,
  alertaLoteSemOb,
  alertasDoProjeto,
  excessoDoOrcamento,
  calcularApagarEm,
  loteLabel,
  parcelaLabel,
  cpfValido,
  formatarCpf,
  mascararCpf,
  planejarParcelas,
  resumirOrcamento,
} from '@/lib/bolsas';

const bolsista = {
  recebe_bolsa: true,
  situacao: 'ativo' as const,
  valor_mensal: 700,
  numero_parcelas: 4,
  primeira_parcela: 1,
};

describe('bolsas: rotulos e CPF', () => {
  it('escreve a parcela curta e longa, sem mes', () => {
    expect(parcelaLabel(3)).toBe('3ª parcela');
    expect(parcelaLabel(3, 'curto')).toBe('3ª');
    expect(parcelaLabel(0)).toBe('');
    expect(loteLabel({ created_at: '2026-12-15T15:00:00Z' })).toBe('Lote de 15/12/2026');
  });

  it('valida, formata e mascara CPF', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(formatarCpf('52998224725')).toBe('529.982.247-25');
    expect(mascararCpf('52998224725')).toBe('***.982.247-**');
    expect(mascararCpf('')).toBe('');
  });
});

describe('bolsas: parcelas e orcamento', () => {
  it('planeja as parcelas em numeros seguidos a partir da primeira parcela', () => {
    const parcelas = planejarParcelas(bolsista);
    expect(parcelas.map((p) => p.numero)).toEqual([1, 2, 3, 4]);
    expect(planejarParcelas({ ...bolsista, primeira_parcela: 3 }).map((p) => p.numero)).toEqual([3, 4, 5, 6]);
    expect(parcelas.every((p) => p.valor === 700)).toBe(true);
  });

  it('nao planeja parcelas para quem nao recebe bolsa ou foi desligado', () => {
    expect(planejarParcelas({ ...bolsista, recebe_bolsa: false })).toEqual([]);
    expect(planejarParcelas({ ...bolsista, situacao: 'desligado' })).toEqual([]);
  });

  it('mantem parcelas ja liberadas ou pagas e completa o restante pulando o numero usado', () => {
    const parcelas = planejarParcelas(bolsista, [
      { numero: 1, situacao: 'paga' },
      { numero: 2, situacao: 'prevista' },
    ]);
    expect(parcelas.map((p) => p.numero)).toEqual([2, 3, 4]);
  });

  it('parcela cancelada nao ocupa vaga: o bolsista ganha a seguinte', () => {
    const parcelas = planejarParcelas(bolsista, [
      { numero: 1, situacao: 'paga' },
      { numero: 2, situacao: 'cancelada' },
    ]);
    expect(parcelas.map((p) => p.numero)).toEqual([3, 4, 5]);
  });

  it('parcela cancelada devolve o valor ao saldo', () => {
    const resumo = resumirOrcamento(3000, [
      { valor: 700, situacao: 'paga' },
      { valor: 700, situacao: 'liberada' },
      { valor: 700, situacao: 'em_processo' },
      { valor: 700, situacao: 'prevista' },
      { valor: 700, situacao: 'cancelada' },
    ]);
    expect(resumo).toMatchObject({ previsto: 2800, pago: 700, aPagar: 2100, liberado: 700, emPagamento: 700, saldoLivre: 200 });
    expect(resumo.percentualPago).toBeCloseTo(23.3, 1);
  });

  it('nao avisa sobre orcamento (o sistema bloqueia) e avisa quando o prazo dos documentos venceu', () => {
    const alertas = alertasDoProjeto(
      { id: 'p1', titulo: 'Projeto', orcamento_total: 1000 },
      [{ valor: 700, situacao: 'prevista' }, { valor: 700, situacao: 'prevista' }],
      [
        { id: 'c1', numero: 2, prazo: '2026-12-10', situacao: 'aberta' },
        { id: 'c2', numero: 1, prazo: '2026-11-10', situacao: 'aprovada' },
      ],
      new Date('2026-12-15T12:00:00'),
    );
    expect(alertas.map((a) => a.tipo)).toEqual(['documentos_atrasados']);
    expect(alertas[0].referenciaId).toBe('c1');
  });

  it('calcula quanto as parcelas passariam do orcamento ao refazer as previstas de um bolsista', () => {
    const parcelas = [
      { valor: 700, situacao: 'paga' as const, bolsista_id: 'b1' },
      { valor: 700, situacao: 'prevista' as const, bolsista_id: 'b1' },
      { valor: 700, situacao: 'prevista' as const, bolsista_id: 'b2' },
      { valor: 700, situacao: 'cancelada' as const, bolsista_id: 'b2' },
    ];
    // b1 refaz a prevista: sai 700 e entram 2 x 700.
    expect(excessoDoOrcamento(2100, parcelas, [{ valor: 700 }, { valor: 700 }], 'b1')).toBe(700);
    expect(excessoDoOrcamento(2800, parcelas, [{ valor: 700 }, { valor: 700 }], 'b1')).toBe(0);
    // Bolsista novo soma às parcelas que já existem.
    expect(excessoDoOrcamento(2800, parcelas, [{ valor: 700 }], null)).toBe(0);
    expect(excessoDoOrcamento(2800, parcelas, [{ valor: 700.01 }], null)).toBe(0.01);
  });

  it('nao acusa atraso no proprio dia do prazo', () => {
    const alertas = alertasDoProjeto(
      { id: 'p1', titulo: 'Projeto', orcamento_total: 5000 },
      [],
      [{ id: 'c1', numero: 1, prazo: '2026-12-15', situacao: 'com_pendencia' }],
      new Date('2026-12-15T18:00:00'),
    );
    expect(alertas).toEqual([]);
  });
});

describe('bolsas: parcelas e pagamentos juntos', () => {
  const parcela = (id: string, numero: number, situacao: 'prevista' | 'paga' | 'cancelada', valor = 700) => ({
    id, bolsista_id: `b-${id}`, projeto_id: 'p1', numero, valor, situacao, competencia_id: null, lote_id: null, ob_numero: '', pago_em: null,
  });
  const competencia = (numero: number) => ({
    id: `c${numero}`, projeto_id: 'p1', numero, prazo: null, situacao: 'aberta' as const, enviado_em: null, avaliado_em: null, observacao: '',
  });

  it('junta documentos e pagamentos por numero, em ordem, sem somar canceladas', () => {
    const grupos = agruparParcelasDoProjeto(
      [parcela('a', 2, 'prevista'), parcela('b', 1, 'paga'), parcela('c', 1, 'cancelada'), parcela('d', 1, 'prevista', 400)],
      [competencia(1), competencia(3)],
    );
    expect(grupos.map((g) => [g.numero, g.competencia?.id ?? null, g.parcelas.map((p) => p.id), g.total])).toEqual([
      [1, 'c1', ['b', 'c', 'd'], 1100],
      [2, null, ['a'], 700],
      [3, 'c3', [], 0],
    ]);
  });
});

describe('bolsas: lotes e guarda dos PDFs', () => {
  it('agrupa so as parcelas liberadas sem lote, por empenho, de qualquer numero de parcela', () => {
    const grupos = agruparParcelasEmLotes([
      { id: 'a', valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000123' },
      { id: 'b', valor: 400.1, situacao: 'liberada', lote_id: null, empenho: '2026ne000123 ' },
      { id: 'c', valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000999' },
      { id: 'd', valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000123' },
      { id: 'e', valor: 700, situacao: 'liberada', lote_id: 'lote-1', empenho: '2026NE000123' },
      { id: 'f', valor: 700, situacao: 'prevista', lote_id: null, empenho: '2026NE000123' },
    ]);
    expect(grupos.map((g) => [g.empenho.toUpperCase(), g.parcelaIds, g.total])).toEqual([
      ['2026NE000123', ['a', 'b', 'd'], 1800.1],
      ['2026NE000999', ['c'], 700],
    ]);
  });

  it('avisa do lote na COFIN ha mais de 30 dias sem OB', () => {
    const lote = { id: 'l1', situacao: 'enviado_cofin' as const, enviado_cofin_em: '2026-11-01T12:00:00Z', empenho: '2026NE000123' };
    expect(alertaLoteSemOb(lote, new Date('2026-11-20T12:00:00Z'))).toBeNull();
    expect(alertaLoteSemOb(lote, new Date('2026-12-15T12:00:00Z'))?.tipo).toBe('lote_sem_ob');
    expect(alertaLoteSemOb({ ...lote, situacao: 'pago' }, new Date('2027-01-15T12:00:00Z'))).toBeNull();
  });

  it('guarda o PDF 30 dias depois de anexado no SUAP, ou 90 dias depois do envio', () => {
    expect(calcularApagarEm('2026-12-01T00:00:00Z', '2026-12-10T00:00:00Z')?.toISOString()).toBe('2027-01-09T00:00:00.000Z');
    expect(calcularApagarEm('2026-12-01T00:00:00Z', null)?.toISOString()).toBe('2027-03-01T00:00:00.000Z');
    expect(calcularApagarEm(null, null)).toBeNull();
  });
});
