import { describe, expect, it } from 'vitest';

import { formatCurrency, normalizeCurrencyZero } from '@/lib/utils';

describe('normalizeCurrencyZero e formatCurrency', () => {
  it('zera -0 e resíduos sub-centavo mantendo centavos reais intactos', () => {
    expect(Object.is(normalizeCurrencyZero(-0), 0)).toBe(true);
    expect(Object.is(normalizeCurrencyZero(-3.6379788e-12), 0)).toBe(true);
    expect(Object.is(normalizeCurrencyZero(-0.004), 0)).toBe(true);
    expect(Object.is(normalizeCurrencyZero(0.004), 0)).toBe(true);
    expect(Object.is(normalizeCurrencyZero(25773.63 - 25773.630000000005), 0)).toBe(true);

    expect(normalizeCurrencyZero(-0.01)).toBe(-0.01);
    expect(normalizeCurrencyZero(0.02)).toBe(0.02);
  });

  it('nunca formata -R$ 0,00 para -0 ou resíduos menores que meio centavo', () => {
    const zeroFormatado = formatCurrency(0).replace(/\u00a0/g, ' ');
    expect(zeroFormatado).toBe('R$ 0,00');

    expect(formatCurrency(-0).replace(/\u00a0/g, ' ')).toBe('R$ 0,00');
    expect(formatCurrency(-3.6379788e-12).replace(/\u00a0/g, ' ')).toBe('R$ 0,00');
    expect(formatCurrency(-0.004).replace(/\u00a0/g, ' ')).toBe('R$ 0,00');

    expect(formatCurrency(-0.01).replace(/\u00a0/g, ' ')).toBe('-R$ 0,01');
    expect(formatCurrency(-68969.77).replace(/\u00a0/g, ' ')).toBe('-R$ 68.969,77');
  });
});
