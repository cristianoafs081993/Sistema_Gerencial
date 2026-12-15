// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  agruparParcelasEmLotes,
  alertaLoteSemOb,
  alertasDoProjeto,
  excessoDoOrcamento,
  calcularApagarEm,
  competenciaLabel,
  cpfValido,
  formatarCpf,
  mascararCpf,
  planejarParcelas,
  resumirOrcamento,
  somarMeses,
} from '@/lib/bolsas';

const bolsista = {
  recebe_bolsa: true,
  situacao: 'ativo' as const,
  valor_mensal: 700,
  numero_parcelas: 4,
  inicio_ano: 2026,
  inicio_mes: 11,
};

describe('bolsas: datas e CPF', () => {
  it('soma meses atravessando o ano', () => {
    expect(somarMeses(2026, 11, 3)).toEqual({ ano: 2027, mes: 2 });
    expect(somarMeses(2026, 1, -1)).toEqual({ ano: 2025, mes: 12 });
  });

  it('escreve o mes curto e longo', () => {
    expect(competenciaLabel(2026, 12)).toBe('dez/2026');
    expect(competenciaLabel(2026, 3, 'longo')).toBe('março de 2026');
    expect(competenciaLabel(2026, 13)).toBe('');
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
  it('planeja as parcelas em meses seguidos a partir do inicio', () => {
    const parcelas = planejarParcelas(bolsista);
    expect(parcelas.map((p) => `${p.numero}:${p.mes}/${p.ano}`)).toEqual(['1:11/2026', '2:12/2026', '3:1/2027', '4:2/2027']);
    expect(parcelas.every((p) => p.valor === 700)).toBe(true);
  });

  it('nao planeja parcelas para quem nao recebe bolsa ou foi desligado', () => {
    expect(planejarParcelas({ ...bolsista, recebe_bolsa: false })).toEqual([]);
    expect(planejarParcelas({ ...bolsista, situacao: 'desligado' })).toEqual([]);
  });

  it('mantem parcelas ja liberadas ou pagas e completa o restante pulando o mes ocupado', () => {
    const parcelas = planejarParcelas(bolsista, [
      { numero: 1, ano: 2026, mes: 11, situacao: 'paga' },
      { numero: 2, ano: 2026, mes: 12, situacao: 'prevista' },
    ]);
    expect(parcelas.map((p) => `${p.numero}:${p.mes}/${p.ano}`)).toEqual(['2:12/2026', '3:1/2027', '4:2/2027']);
  });

  it('parcela cancelada libera o mes e devolve o valor ao saldo', () => {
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
        { id: 'c1', ano: 2026, mes: 11, prazo: '2026-12-10', situacao: 'aberta' },
        { id: 'c2', ano: 2026, mes: 10, prazo: '2026-11-10', situacao: 'aprovada' },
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
      [{ id: 'c1', ano: 2026, mes: 11, prazo: '2026-12-15', situacao: 'com_pendencia' }],
      new Date('2026-12-15T18:00:00'),
    );
    expect(alertas).toEqual([]);
  });
});

describe('bolsas: lotes e guarda dos PDFs', () => {
  it('agrupa so as parcelas liberadas sem lote, por mes e empenho', () => {
    const grupos = agruparParcelasEmLotes([
      { id: 'a', ano: 2026, mes: 11, valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000123' },
      { id: 'b', ano: 2026, mes: 11, valor: 400.1, situacao: 'liberada', lote_id: null, empenho: '2026ne000123 ' },
      { id: 'c', ano: 2026, mes: 11, valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000999' },
      { id: 'd', ano: 2026, mes: 12, valor: 700, situacao: 'liberada', lote_id: null, empenho: '2026NE000123' },
      { id: 'e', ano: 2026, mes: 11, valor: 700, situacao: 'liberada', lote_id: 'lote-1', empenho: '2026NE000123' },
      { id: 'f', ano: 2026, mes: 11, valor: 700, situacao: 'prevista', lote_id: null, empenho: '2026NE000123' },
    ]);
    expect(grupos.map((g) => [g.ano, g.mes, g.parcelaIds, g.total])).toEqual([
      [2026, 11, ['a', 'b'], 1100.1],
      [2026, 11, ['c'], 700],
      [2026, 12, ['d'], 700],
    ]);
  });

  it('avisa do lote na COFIN ha mais de 30 dias sem OB', () => {
    const lote = { id: 'l1', situacao: 'enviado_cofin' as const, enviado_cofin_em: '2026-11-01T12:00:00Z', ano: 2026, mes: 10 };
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
