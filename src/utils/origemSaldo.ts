import type { Atividade, Empenho } from '@/types';
import { normalizeCurrencyZero } from '@/lib/utils';

/**
 * De onde veio o saldo de uma origem:
 * - `suap`: todas as atividades com valor planejado têm o saldo oficial do Plano de Ação do SUAP,
 *   então o saldo é a soma desses saldos e o empenhado é o que o SUAP já consumiu (planejado − saldo).
 * - `siafi`: falta o saldo do SUAP em alguma atividade (ou a origem não tem atividades), então o saldo
 *   é o planejado menos os empenhos do SIAFI da origem.
 */
export type OrigemSaldoFonte = 'suap' | 'siafi';

export type OrigemResumo = {
  origem: string;
  planejado: number;
  /** Empenhado usado no saldo: o consumo do SUAP quando `fonte` é `suap`, senão o SIAFI. */
  empenhado: number;
  /** Soma dos empenhos do exercício no SIAFI, sempre exibida para conferência. */
  empenhadoSiafi: number;
  saldo: number;
  percentual: number;
  fonte: OrigemSaldoFonte;
};

export const getOrigemKey = (origem?: string | null) => origem || 'Sem origem';

type AtividadeSaldoInput = Pick<Atividade, 'valorTotal' | 'saldoDisponivel'>;

/** Saldo e consumo do SUAP de um conjunto de atividades, ou `null` se falta o saldo oficial em alguma. */
export function resumirSaldoSuap(atividades: AtividadeSaldoInput[]) {
  let planejado = 0;
  let saldo = 0;
  let comSaldo = 0;

  for (const atividade of atividades) {
    const valor = atividade.valorTotal || 0;
    planejado += valor;
    if (atividade.saldoDisponivel != null) {
      saldo += atividade.saldoDisponivel;
      comSaldo += 1;
    } else if (valor > 0) {
      return null;
    }
  }

  if (comSaldo === 0) return null;
  saldo = normalizeCurrencyZero(saldo);
  return { planejado, saldo, consumido: normalizeCurrencyZero(planejado - saldo) };
}

export function buildDadosPorOrigem(atividades: Atividade[], empenhosCorrente: Empenho[]): OrigemResumo[] {
  const atividadesPorOrigem = new Map<string, Atividade[]>();
  const empenhadoSiafiPorOrigem = new Map<string, number>();

  atividades.forEach((atividade) => {
    const key = getOrigemKey(atividade.origemRecurso);
    const lista = atividadesPorOrigem.get(key) ?? [];
    lista.push(atividade);
    atividadesPorOrigem.set(key, lista);
  });

  empenhosCorrente.forEach((empenho) => {
    if (empenho.status === 'cancelado') return;
    const key = getOrigemKey(empenho.origemRecurso);
    empenhadoSiafiPorOrigem.set(key, (empenhadoSiafiPorOrigem.get(key) ?? 0) + (empenho.valor || 0));
  });

  const origens = new Set([...atividadesPorOrigem.keys(), ...empenhadoSiafiPorOrigem.keys()]);

  return Array.from(origens)
    .map((origem): OrigemResumo => {
      const lista = atividadesPorOrigem.get(origem) ?? [];
      const empenhadoSiafi = empenhadoSiafiPorOrigem.get(origem) ?? 0;
      const suap = resumirSaldoSuap(lista);
      const planejado = suap?.planejado ?? lista.reduce((total, atividade) => total + (atividade.valorTotal || 0), 0);
      const empenhado = suap ? suap.consumido : empenhadoSiafi;
      const saldo = suap ? suap.saldo : normalizeCurrencyZero(planejado - empenhadoSiafi);

      return {
        origem,
        planejado,
        empenhado,
        empenhadoSiafi,
        saldo,
        percentual: planejado > 0 ? (empenhado / planejado) * 100 : 0,
        fonte: suap ? 'suap' : 'siafi',
      };
    })
    .filter((item) => item.planejado > 0 || item.empenhado > 0 || item.empenhadoSiafi > 0)
    .sort((a, b) => b.saldo - a.saldo || b.planejado - a.planejado || a.origem.localeCompare(b.origem));
}
