/**
 * Percentuais exibidos no painel nunca arredondam para cima: 99,989% vira "99,9%", não "100,0%".
 * Truncamos em direção ao zero, depois de limpar o ruído de ponto flutuante (ex.: 91,7 * 10 = 916,9999…).
 */
export function truncatePercent(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const scaled = Math.round(value * factor * 1e6) / 1e6;
  const truncated = Math.trunc(scaled) / factor;
  return truncated === 0 ? 0 : truncated;
}

/** Percentual truncado no formato brasileiro, com o sinal de %: `formatPercentTruncado(99.989) === '99,9%'`. */
export function formatPercentTruncado(value: number, decimals = 1): string {
  return `${truncatePercent(value, decimals).toFixed(decimals).replace('.', ',')}%`;
}
