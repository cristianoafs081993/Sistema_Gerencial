import { describe, expect, it } from 'vitest';
import type { Atividade, Empenho } from '@/types';
import { buildDadosPorOrigem, resumirSaldoSuap } from '@/utils/origemSaldo';

const atividade = (partial: Partial<Atividade>): Atividade =>
  ({ id: Math.random().toString(36), atividade: 'A', valorTotal: 0, origemRecurso: '231796', ...partial }) as Atividade;

const empenho = (partial: Partial<Empenho>): Empenho =>
  ({ id: Math.random().toString(36), numero: 'NE', valor: 0, origemRecurso: '231796', status: 'pendente', tipo: 'exercicio', ...partial }) as Empenho;

describe('origemSaldo', () => {
  it('usa o saldo oficial do SUAP quando todas as atividades o possuem, como o modal da origem', () => {
    // Cenario real: unidade com saldo SUAP baixo e empenhos SIAFI de todo o campus.
    const [linha] = buildDadosPorOrigem(
      [
        atividade({ valorTotal: 2_000_000, saldoDisponivel: 16_000 }),
        atividade({ valorTotal: 340_000, saldoDisponivel: 0 }),
        atividade({ valorTotal: 0 }), // legada, sem saldo e sem planejado: nao invalida o SUAP
      ],
      [empenho({ valor: 2_180_000 }), empenho({ valor: 999, status: 'cancelado' })],
    );

    expect(linha).toMatchObject({
      origem: '231796',
      fonte: 'suap',
      planejado: 2_340_000,
      saldo: 16_000,
      empenhado: 2_324_000,
      empenhadoSiafi: 2_180_000,
    });
    expect(linha.planejado - linha.empenhado).toBe(linha.saldo);
  });

  it('volta ao planejado menos SIAFI quando falta o saldo do SUAP ou a origem nao tem atividades', () => {
    const linhas = buildDadosPorOrigem(
      [atividade({ origemRecurso: '261941', valorTotal: 800 }), atividade({ origemRecurso: '261941', valorTotal: 200, saldoDisponivel: 50 })],
      [empenho({ origemRecurso: '261941', valor: 500 }), empenho({ origemRecurso: '230446', valor: 100 })],
    );

    expect(linhas.find((l) => l.origem === '261941')).toMatchObject({ fonte: 'siafi', planejado: 1000, empenhado: 500, saldo: 500 });
    expect(linhas.find((l) => l.origem === '230446')).toMatchObject({ fonte: 'siafi', planejado: 0, empenhado: 100, saldo: -100 });
  });

  it('resumirSaldoSuap retorna null sem saldo oficial', () => {
    expect(resumirSaldoSuap([])).toBeNull();
    expect(resumirSaldoSuap([{ valorTotal: 10 }])).toBeNull();
    expect(resumirSaldoSuap([{ valorTotal: 10, saldoDisponivel: 4 }])).toEqual({ planejado: 10, saldo: 4, consumido: 6 });
  });
});
