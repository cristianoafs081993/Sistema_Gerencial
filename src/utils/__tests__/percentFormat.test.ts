import { describe, expect, it } from 'vitest';
import { formatPercentTruncado, truncatePercent } from '../percentFormat';

describe('formatPercentTruncado', () => {
  it('não arredonda para 100% quando ainda falta valor', () => {
    expect(formatPercentTruncado((3_419_433.51 / 3_419_820.6) * 100)).toBe('99,9%');
    expect(formatPercentTruncado(99.99, 0)).toBe('99%');
  });

  it('mostra 100% só quando o valor chega lá', () => {
    expect(formatPercentTruncado(100)).toBe('100,0%');
    expect(formatPercentTruncado((3_419_820.6 / 3_419_820.6) * 100)).toBe('100,0%');
  });

  it('ignora o ruído de ponto flutuante', () => {
    expect(formatPercentTruncado(91.7)).toBe('91,7%');
    expect(formatPercentTruncado((0.7 / 1) * 100)).toBe('70,0%');
    expect(truncatePercent(73.35)).toBe(73.3);
  });

  it('trunca em direção ao zero e trata valores inválidos', () => {
    expect(formatPercentTruncado(-12.38)).toBe('-12,3%');
    expect(formatPercentTruncado(-0.04)).toBe('0,0%');
    expect(formatPercentTruncado(Number.NaN)).toBe('0,0%');
  });
});
