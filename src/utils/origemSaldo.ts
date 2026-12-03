import type { Atividade, Empenho } from '@/types';
import { normalizeCurrencyZero } from '@/lib/utils';

/**
 * Resumo de uma origem de recurso (PTRES) com os dois saldos que o dashboard mostra:
 * - `saldo` (a empenhar): planejado menos os empenhos do exercício no SIAFI;
 * - `saldoSuap` (livre no SUAP): soma do saldo disponível das atividades no Plano de Ação do SUAP,
 *   que já desconta o que está em requisição (RD) mesmo sem empenho. `null` quando falta esse
 *   saldo em alguma atividade com valor planejado.
 * A diferença entre os dois é o valor em requisição no SUAP que ainda não virou empenho.
 */
export type OrigemResumo = {
  origem: string;
  planejado: number;
  /** Empenhos do exercício no SIAFI (não cancelados). */
  empenhado: number;
  /** A empenhar: planejado − empenhado SIAFI. */
  saldo: number;
  /** Livre no SUAP: soma do saldo disponível das atividades. */
  saldoSuap: number | null;
  percentual: number;
};

export const getOrigemKey = (origem?: string | null) => origem || 'Sem origem';

type AtividadeSaldoInput = Pick<Atividade, 'valorTotal' | 'saldoDisponivel'>;

/** Soma do saldo disponível do SUAP, ou `null` se falta o saldo oficial em alguma atividade planejada. */
export function somarSaldoSuap(atividades: AtividadeSaldoInput[]): number | null {
  let saldo = 0;
  let comSaldo = 0;

  for (const atividade of atividades) {
    if (atividade.saldoDisponivel != null) {
      saldo += atividade.saldoDisponivel;
      comSaldo += 1;
    } else if ((atividade.valorTotal || 0) > 0) {
      return null;
    }
  }

  return comSaldo === 0 ? null : normalizeCurrencyZero(saldo);
}

export function buildDadosPorOrigem(atividades: Atividade[], empenhosCorrente: Empenho[]): OrigemResumo[] {
  const atividadesPorOrigem = new Map<string, Atividade[]>();
  const empenhadoPorOrigem = new Map<string, number>();

  atividades.forEach((atividade) => {
    const key = getOrigemKey(atividade.origemRecurso);
    const lista = atividadesPorOrigem.get(key) ?? [];
    lista.push(atividade);
    atividadesPorOrigem.set(key, lista);
  });

  empenhosCorrente.forEach((empenho) => {
    if (empenho.status === 'cancelado') return;
    const key = getOrigemKey(empenho.origemRecurso);
    empenhadoPorOrigem.set(key, (empenhadoPorOrigem.get(key) ?? 0) + (empenho.valor || 0));
  });

  const origens = new Set([...atividadesPorOrigem.keys(), ...empenhadoPorOrigem.keys()]);

  return Array.from(origens)
    .map((origem): OrigemResumo => {
      const lista = atividadesPorOrigem.get(origem) ?? [];
      const planejado = lista.reduce((total, atividade) => total + (atividade.valorTotal || 0), 0);
      const empenhado = empenhadoPorOrigem.get(origem) ?? 0;

      return {
        origem,
        planejado,
        empenhado,
        saldo: normalizeCurrencyZero(planejado - empenhado),
        saldoSuap: somarSaldoSuap(lista),
        percentual: planejado > 0 ? (empenhado / planejado) * 100 : 0,
      };
    })
    .filter((item) => item.planejado > 0 || item.empenhado > 0)
    .sort((a, b) => b.saldo - a.saldo || b.planejado - a.planejado || a.origem.localeCompare(b.origem));
}
