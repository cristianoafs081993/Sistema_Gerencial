import type { Empenho, OperacaoEmpenho } from '@/types';

export type EmpenhoAnulado = {
  /** Maior saldo que a NE chegou a ter antes de ser anulada. */
  valorOriginal: number;
  /** Data da última anulação (dd/MM/aaaa, como vem do Portal). */
  dataAnulacao: string;
};

type Operacao = Pick<OperacaoEmpenho, 'data' | 'operacao' | 'valorTotal'>;

const toSortableDate = (data: string) => data.split('/').reverse().join('');

const getSinal = (operacao: string) => {
  const normalized = operacao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  if (normalized.startsWith('ANULACAO')) return -1;
  if (normalized.startsWith('INCLUSAO') || normalized.startsWith('REFORCO')) return 1;
  return 0;
};

/** O SIAFI entrega o empenhado líquido; NE do exercício com valor zero foi toda anulada. */
export const isEmpenhoZerado = (empenho: Pick<Empenho, 'tipo' | 'valor'>) =>
  empenho.tipo !== 'rap' && empenho.valor === 0;

/**
 * Reconstrói o valor que a NE teve antes da anulação a partir do histórico de
 * operações de todos os seus itens. Usa o maior saldo, e não a soma das
 * inclusões e reforços, para não contar duas vezes um valor anulado e reforçado.
 */
export function calcularEmpenhoAnulado(operacoes: Operacao[]): EmpenhoAnulado | null {
  const ordenadas = operacoes
    .map((operacao) => ({ ...operacao, chave: toSortableDate(operacao.data), sinal: getSinal(operacao.operacao) }))
    .filter((operacao) => operacao.sinal !== 0)
    // No mesmo dia, as entradas vêm antes das anulações.
    .sort((a, b) => a.chave.localeCompare(b.chave) || b.sinal - a.sinal);

  let saldo = 0;
  let maiorSaldo = 0;
  let dataAnulacao = '';
  for (const operacao of ordenadas) {
    saldo += operacao.sinal * Math.round(operacao.valorTotal * 100);
    maiorSaldo = Math.max(maiorSaldo, saldo);
    if (operacao.sinal < 0) dataAnulacao = operacao.data;
  }

  // Sem anulação que zere a NE o histórico está incompleto: não afirmar nada.
  if (!dataAnulacao || maiorSaldo <= 0 || saldo !== 0) return null;
  return { valorOriginal: maiorSaldo / 100, dataAnulacao };
}
