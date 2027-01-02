// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { PriceResearchCandidate } from '@/lib/priceResearch';
import { rankServiceEntries } from '@/lib/priceCatalog';
import { buildSimilarCandidates, isServiceUnrecognized, type SimilarSearch, type SimilarVerdict } from '@/lib/similarPrices';
import { buildReviewPrompt, sanitizeReviewGroups } from '../../../supabase/functions/pesquisar-precos/similarMaterials';
import { chooseServiceUnit, serviceUnitOptions, shortlistServices } from '../../../supabase/functions/pesquisar-precos/similarServices';

const NAME = 'ARBITRAGEM / MEDIACAO DE DIREITO CIVIL,  COMERCIAL OU DESPORTIVO';
const row = (patch: Record<string, unknown>) => ({
  idCompra: 'c1', descricaoItem: NAME, descricaoDetalhadaItem: NAME, objetoCompra: 'Serviço de arbitragem',
  siglaUnidadeMedida: 'UN', nomeUnidadeMedida: 'UNIDADE', quantidade: 10, precoUnitario: 100, ...patch,
});
const many = (count: number, patch: Record<string, unknown>) => Array.from({ length: count }, () => row(patch));
const item = { description: 'Arbitragem de futsal', quantity: 10, unit: '', targetMeasureUnit: null, referenceUnitCost: null };

describe('unidade comparada em serviços', () => {
  const limpeza = [...many(10, { siglaUnidadeMedida: 'POSTO/M', precoUnitario: 5000 }), ...many(5, { siglaUnidadeMedida: 'M2', precoUnitario: 6 }), ...many(1, { siglaUnidadeMedida: 'H', precoUnitario: 18 })];
  const choose = (patch: object, rows = limpeza) => chooseServiceUnit({ ...item, ...patch }, rows, serviceUnitOptions(rows));

  it('lista as unidades da mais comum para a menos comum', () => {
    expect(serviceUnitOptions(limpeza).map(({ unit, count }) => `${unit} ${count}`)).toEqual(['POSTO/M 10', 'M2 5', 'H 1']);
  });

  it('usa o valor do PCA para achar a unidade, sem aceitar unidade rara', () => {
    expect(choose({ referenceUnitCost: 18.34 })).toBe('M2');
    expect(choose({ referenceUnitCost: 60000 })).toBe('POSTO/M');
    expect(choose({})).toBe('POSTO/M');
  });

  it('respeita a escolha da pessoa e a unidade do PCA quando ela diz algo', () => {
    expect(choose({ targetMeasureUnit: 'H', referenceUnitCost: 18.34 })).toBe('H');
    expect(choose({ unit: 'M2' })).toBe('M2');
    expect(choose({ unit: 'UN' }, [...limpeza, ...many(3, {})])).toBe('POSTO/M');
  });
});

describe('compras mais próximas do serviço', () => {
  it('põe na frente quem descreve o mesmo serviço e tira o nome repetido do código', () => {
    const [first, ...others] = shortlistServices(item, [
      row({ idCompra: 'a', descricaoDetalhadaItem: `${NAME} Arbitragem de xadrez` }),
      row({ idCompra: 'b', descricaoDetalhadaItem: 'Arbitragem / Mediação de Direito Civil,  Comercial ou Desportivo Árbitros para jogos de futsal' }),
      row({ idCompra: 'c' }),
    ]);
    expect(first.label).toBe('Árbitros para jogos de futsal');
    expect(others.at(-1)).toMatchObject({ label: 'Serviço de arbitragem' });
  });

  it('junta lotes iguais e não deixa uma compra ocupar a lista', () => {
    const lots = Array.from({ length: 9 }, (_, index) => row({ descricaoDetalhadaItem: `Futsal lote ${index}` }));
    expect(shortlistServices(item, [...many(5, {})])).toHaveLength(1);
    expect(shortlistServices(item, lots)).toHaveLength(3);
  });
});

describe('preços de serviço depois da avaliação', () => {
  const search = (prices: number[]): SimilarSearch => ({
    kind: 'service',
    target: 'Arbitragem de futsal',
    materials: prices.map((price, index) => ({
      catalogCode: String(index + 1), description: 'x', score: 1, differences: [],
      candidates: [{ id: `p${index + 1}`, comparableUnitPrice: price, selected: false } as PriceResearchCandidate],
    })),
  });
  const says = (...verdicts: SimilarVerdict['verdict'][]) => verdicts.map((verdict, index) => ({ catalogCode: String(index + 1), verdict, reason: 'motivo' }));

  it('marca tudo o que o Gemini aceitou, menos preço muito longe dos demais', () => {
    const result = buildSimilarCandidates(search([270, 300, 9000, 320, 50, 80]), says('equivalent', 'equivalent', 'equivalent', 'equivalent', 'similar', 'different'));
    expect(buildSimilarCandidates(search([270, 300, 250]), says('equivalent', 'similar', 'similar')).map(({ id, selected }) => `${id} ${selected}`)).toEqual(['p1 true', 'p2 true', 'p3 true']);
    expect(result.filter(({ selected }) => selected).map(({ id }) => id)).toEqual(['p1', 'p2', 'p4']);
    expect(result.filter(({ selected }) => !selected).map(({ id, matchType }) => `${id} ${matchType}`)).toEqual(['p3 exact', 'p5 exact']);
    expect(result.find(({ id }) => id === 'p3')?.exclusionReason).toMatch(/muito longe/);
    expect(result.every(({ selected, exclusionReason }) => selected || exclusionReason)).toBe(true);
  });

  it('sem avaliação, ou sem nada reconhecido, marca os de descrição mais próxima', () => {
    for (const verdicts of [null, says('different', 'different')]) {
      const result = buildSimilarCandidates(search([270, 300]), verdicts);
      expect(result).toHaveLength(2);
      expect(result.every(({ selected }) => selected)).toBe(true);
    }
    expect(isServiceUnrecognized({ kind: 'service' }, says('different', 'different'))).toBe(true);
    expect(isServiceUnrecognized({ kind: 'service' }, undefined)).toBe(false);
  });

  it('explica ao Gemini que os candidatos são compras do mesmo CATSER', () => {
    const materials = Array.from({ length: 30 }, (_, index) => ({ catalogCode: String(index + 1), description: 'Arbitragem' }));
    const groups = sanitizeReviewGroups([{ localId: 'a', kind: 'service', target: 'Arbitragem de futsal', materials }, { localId: 'b', target: 'CLIPE', materials }]);
    expect(groups.map((group) => group.materials.length)).toEqual([20, 12]);
    expect(buildReviewPrompt(groups)).toMatch(/ITEM 1 \(SERVIÇO\): Arbitragem de futsal/);
    expect(buildReviewPrompt(groups)).toMatch(/ITEM 2: CLIPE/);
    expect(buildReviewPrompt([groups[1]])).not.toMatch(/SERVIÇO/);
  });
});

describe('sugestão de CATSER', () => {
  const entries: Parameters<typeof rankServiceEntries>[1] = [
    ['1', 'BUFFET', 'SERVI¿S DE ALIMENTA¿O > INVALIDO', 'buffet servi s de alimenta o invalido'],
    ['2', 'REFEICOES INDUSTRIAIS', 'SERVI¿S DE ALIMENTA¿O > INVALIDO', 'refeicoe industriai servi s de alimenta o invalido'],
    ['3', 'LOCACAO DE VEICULOS', 'SERVI¿S DE TRANSPORTE > INVALIDO', 'locacao de veiculo servi s de transporte invalido'],
  ];

  it('inclui os códigos da classe do PCA mesmo com nome diferente', () => {
    expect(rankServiceEntries('Almoço para servidores', entries, 'SERVIÇOS DE ALIMENTAÇÃO').map(({ code }) => code)).toEqual(['1', '2']);
    expect(rankServiceEntries('Almoço para servidores', entries)).toEqual([]);
  });

  it('entende as palavras do dia a dia', () => {
    expect(rankServiceEntries('Aluguel de ônibus', entries)[0].code).toBe('3');
    expect(rankServiceEntries('Coffee break', entries)[0].code).toBe('1');
  });
});
