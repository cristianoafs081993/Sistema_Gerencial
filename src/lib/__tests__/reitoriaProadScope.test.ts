// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { isPlanoInternoProad, isReitoriaUasg, scopeEmpenhosToCampus } from '@/lib/reitoriaProadScope';

describe('escopo PROAD na Reitoria', () => {
  it.each([
    'L20RLP01ADN',
    'L20RGP60ADN',
    'L20RLP60ADN',
    'L20RLP99ADN',
    'L00PWP99ADN',
    'L2994P99ADN',
    'L20RLP01ADN - PROAD-Gestão Administrativa da Unidade - Ação 20RL.231796.3',
    ' l20rlp01adn ',
  ])('reconhece o PI %s como da PROAD', (pi) => {
    expect(isPlanoInternoProad(pi)).toBe(true);
  });

  it.each([
    'L20TPP99GPN', // folha (DIGPE)
    'L09HBP99GPN', // contribuição patronal
    'L20RLP19ENN', // PROEN
    'L21IVP23AEN', // DIAE
    'L20RLP01TIN',
    'TED 973032',
    'HFJ47B1900N',
    '',
    null,
    undefined,
  ])('não reconhece o PI %s como da PROAD', (pi) => {
    expect(isPlanoInternoProad(pi)).toBe(false);
  });

  it('na Reitoria mantém só os empenhos da PROAD; nos campi não recorta nada', () => {
    const empenhos = [
      { numero: '1', planoInterno: 'L20RLP01ADN' },
      { numero: '2', planoInterno: 'L20TPP99GPN' },
      { numero: '3', planoInterno: undefined },
    ];

    expect(isReitoriaUasg('158155')).toBe(true);
    expect(scopeEmpenhosToCampus(empenhos, '158155').map((e) => e.numero)).toEqual(['1']);
    expect(scopeEmpenhosToCampus(empenhos, '158366')).toBe(empenhos);
  });
});
