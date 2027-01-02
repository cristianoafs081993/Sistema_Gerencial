import { describe, expect, it } from 'vitest';
import { buildSimilarCandidates, formatPackaging, type SimilarSearch } from '@/lib/similarPrices';
import { filterCatalogEntriesByClass } from '@/lib/priceCatalog';
import { comparablePrice, packageOptions, withPackage } from '../../../supabase/functions/pesquisar-precos/comparablePrice';
import {
  buildReviewPrompt,
  compareDescriptions,
  parseAttributes,
  parseCatalogResponse,
  parseReviewResponse,
  sanitizeReviewGroups,
  shortlistMaterials,
} from '../../../supabase/functions/pesquisar-precos/similarMaterials';

const faixa = 'FAIXA DIVULGAÇÃO DE EVENTOS, MATERIAL: PAPEL FOTOGRÁFICO , COMPRIMENTO: 120 CM, LARGURA: 80 CM, APLICAÇÃO: EM EVENTOS, PARA DIVULGAÇÃO';

describe('comparação de descrições do CATMAT', () => {
  it('separa características com vírgula no valor e no número', () => {
    const attributes = parseAttributes('POTE, DIÂMETRO: 6,8 CM, APLICAÇÃO: EM EVENTOS, PARA DIVULGAÇÃO, COR: AZUL');
    expect(Object.fromEntries(attributes)).toEqual({
      DIAMETRO: '6,8 CM', APLICACAO: 'EM EVENTOS, PARA DIVULGACAO', COR: 'AZUL',
    });
  });

  it('trata 80 CM e 0,80 M como iguais e aponta a diferença de material', () => {
    const result = compareDescriptions(faixa, faixa.replace('80 CM', '0,80 M').replace('PAPEL FOTOGRÁFICO', 'LONA'));
    expect(result.incompatible).toBe(false);
    expect(result.differences).toEqual(['material lona (pedido: papel fotografico)']);
  });

  it('descarta o próprio CATMAT e medida que difere mais de duas vezes', () => {
    const rows = [
      { codigoItemCatalogo: 1, descricaoItem: faixa },
      { codigoItemCatalogo: 2, descricaoItem: faixa.replace('120 CM', '4 M') },
      { codigoItemCatalogo: 3, descricaoItem: faixa.replace('120 CM', '100 CM') },
    ];
    expect(shortlistMaterials(faixa, '1', rows).map((material) => material.catalogCode)).toEqual(['3']);
  });
});

describe('avaliação em grupo pelo Gemini', () => {
  const groups = sanitizeReviewGroups([
    { localId: 'a', target: 'ITEM A', materials: [{ catalogCode: '10', description: 'X' }] },
    { localId: 'b', target: 'ITEM B', materials: [{ catalogCode: '20', description: 'Y' }] },
    { localId: 'c', target: 'ITEM C', materials: [] },
  ]);

  it('junta vários itens em um só prompt', () => {
    expect(groups.map((group) => group.localId)).toEqual(['a', 'b']);
    expect(buildReviewPrompt(groups)).toContain('ITEM 2: ITEM B');
  });

  it('ignora códigos que não foram enviados e itens sem resposta', () => {
    const text = JSON.stringify({ itens: [{ item: 1, candidatos: [
      { codigo: '10', classe: 'Similar', motivo: 'Muda a cor' }, { codigo: '99', classe: 'equivalente', motivo: '' },
    ] }] });
    expect(parseReviewResponse(text, groups)).toEqual([
      { localId: 'a', verdicts: [{ catalogCode: '10', verdict: 'similar', reason: 'Muda a cor' }] },
    ]);
    expect(parseReviewResponse('texto solto', groups)).toEqual([]);
  });
});

describe('buildSimilarCandidates', () => {
  const material = (catalogCode: string, score: number) => ({
    catalogCode, description: '', score, differences: ['cor azul (pedido: verde)'], candidates: [{ id: catalogCode, comparableUnitPrice: 10, selected: false } as never],
  });
  const search: SimilarSearch = { target: '', materials: [material('1', 0.9), material('2', 0.4)] };

  it('segue o Gemini quando há avaliação', () => {
    const result = buildSimilarCandidates(search, [{ catalogCode: '2', verdict: 'equivalent', reason: 'Igual' }]);
    expect(result.map(({ id, matchType, selected }) => ({ id, matchType, selected }))).toEqual([{ id: '2', matchType: 'equivalent', selected: true }]);
  });

  it('sem avaliação, mostra só os mais próximos, com motivo', () => {
    const result = buildSimilarCandidates(search, null);
    expect(result.map((candidate) => candidate.id)).toEqual(['1']);
    expect(result[0]).toMatchObject({ selected: true, exclusionReason: '' });
    expect(result[0].aiReason).toContain('cor azul');
  });
});

describe('embalagem do item', () => {
  const row = (sigla: string, capacity: number, measure: string | null, price = 2) => ({
    siglaUnidadeFornecimento: sigla, capacidadeUnidadeFornecimento: capacity, siglaUnidadeMedida: measure, precoUnitario: price,
  });
  const box = { unit: 'CX', targetCapacity: null, targetMeasureUnit: null };
  const rows = [row('CX', 100, 'UN'), row('CX', 100, 'UN'), row('CX', 50, 'UN'), row('UN', 0, null)];

  it('usa a embalagem mais comum e só compara conteúdo igual', () => {
    const options = packageOptions(box, rows);
    expect(options.map(formatPackaging)).toEqual(['CX com 100 UN', 'CX com 50 UN']);
    const item = withPackage(box, options);
    expect(rows.map((source) => comparablePrice(item, source).compatible)).toEqual([true, true, false, false]);
  });

  it('respeita a embalagem informada', () => {
    const chosen = { ...box, targetCapacity: 50, targetMeasureUnit: 'UN' };
    expect(withPackage(chosen, packageOptions(chosen, rows))).toBe(chosen);
  });

  it('compara tubo com UN e não mexe em item com unidade simples', () => {
    const tube = withPackage({ ...box, unit: 'TBO' }, packageOptions({ ...box, unit: 'TBO' }, [row('UN', 0, null)]));
    expect(comparablePrice(tube, row('UN', 0, null))).toEqual({ price: 2, compatible: true });
    expect(packageOptions({ ...box, unit: 'UN' }, rows)).toEqual([]);
  });
});

describe('sugestão de CATMAT', () => {
  const groups = sanitizeReviewGroups([{ localId: 'a', target: 'Garrafa térmica', materials: [
    { catalogCode: '100001', description: 'GARRAFA VIDRO' }, { catalogCode: '100002', description: 'GARRAFA TÉRMICA' },
  ] }], 30);

  it('descarta códigos inventados ou repetidos pelo Gemini', () => {
    const codigos = ['100002', '999999', '100002'].map((codigo) => ({ codigo, motivo: 'ok' }));
    expect(parseCatalogResponse(JSON.stringify({ itens: [{ item: 1, codigos }] }), groups))
      .toEqual([{ localId: 'a', picks: [{ catalogCode: '100002', reason: 'ok' }] }]);
    expect(parseCatalogResponse('não é json', groups)).toEqual([]);
  });

  it('limita o catálogo à classe do PCA', () => {
    const entry = (code: string, classe: string) => [code, 'X', `GRUPO > ${classe} > PDM`, 'x'] as [string, string, string, string];
    expect(filterCatalogEntriesByClass([entry('1', 'GARRAFAS E JARROS'), entry('2', 'SACOS')], 'Garrafas e  Jarros').map(([code]) => code)).toEqual(['1']);
  });
});
