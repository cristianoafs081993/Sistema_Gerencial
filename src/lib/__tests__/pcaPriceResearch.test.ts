// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { mapPncpPcaItem, type PcaItem } from '@/lib/pcaCompras';
import {
  buildPcaPriceResearchDraft,
  getPcaItemPriceResearchBlock,
  getServicePriceNote,
  needsProductDescription,
  readPcaPriceResearchDraft,
} from '@/lib/pcaPriceResearch';
import { comparablePrice } from '../../../supabase/functions/pesquisar-precos/comparablePrice';

function pcaItem(patch: Partial<PcaItem>): PcaItem {
  const base = mapPncpPcaItem({
    cnpj: '10877412000168',
    codigoUnidade: '158366',
    anoPca: 2027,
    numeroItem: 1,
    classificacaoCatalogoId: 1,
    grupoContratacaoCodigo: '158366-2/2027',
    grupoContratacaoNome: 'Insumos para unidade industrial',
  });
  return {
    ...base!,
    codigoItemCatalogo: '461092',
    nomePdmMaterial: 'SAL',
    descricaoItemCatalogo: 'TIPO: REFINADO',
    quantidadeItem: 300,
    valorUnitarioItem: 2,
    siglaUnidadeFornecimento: 'KG',
    nomeUnidadeFornecimento: 'KG',
    ...patch,
  };
}

const context = { ano: 2027, campusNome: 'Currais Novos', codigoUasg: '158366' };

describe('pcaPriceResearch', () => {
  it('aceita material e serviço; com código exige quantidade', () => {
    expect(getPcaItemPriceResearchBlock(pcaItem({}))).toBeNull();
    expect(getPcaItemPriceResearchBlock(pcaItem({ tipoItem: 'S', codigoItemCatalogo: '12807' }))).toBeNull();
    expect(getPcaItemPriceResearchBlock(pcaItem({ tipoItem: null }))).toMatch(/material ou serviço/);
    expect(getPcaItemPriceResearchBlock(pcaItem({ codigoItemCatalogo: null, quantidadeItem: 0 }))).toBeNull();
    expect(getPcaItemPriceResearchBlock(pcaItem({ quantidadeItem: 0 }))).toMatch(/quantidade/);
  });

  it('monta a pesquisa com nome do material, origem e campus', () => {
    const draft = buildPcaPriceResearchDraft([pcaItem({})], context);
    expect(draft).toMatchObject({
      objectDescription: 'Insumos para unidade industrial',
      institutionUnit: 'Campus Currais Novos',
      sourceFile: 'PCA 2027 (UASG 158366) - contratação 158366-2/2027',
    });
    expect(draft.items[0]).toMatchObject({
      description: 'SAL, TIPO: REFINADO',
      catalogType: 'material',
      catalogCode: '461092',
      quantity: 300,
      unit: 'KG',
      targetCapacity: 1,
      targetMeasureUnit: 'KG',
      referenceUnitCost: 2,
      searchStatus: 'idle',
    });
  });

  it('soma itens de mesmo CATMAT e unidade e mantém separados os de unidade diferente', () => {
    const draft = buildPcaPriceResearchDraft([
      pcaItem({ key: 'a' }),
      pcaItem({ key: 'b', quantidadeItem: 100, valorUnitarioItem: 6, grupoContratacaoCodigo: '158366-3/2027' }),
      pcaItem({ key: 'c', siglaUnidadeFornecimento: 'FR', nomeUnidadeFornecimento: 'Frasco 20 ML' }),
      pcaItem({ key: 'd', siglaUnidadeFornecimento: 'FR', nomeUnidadeFornecimento: 'Frasco 10 ML' }),
    ], context);
    expect(draft.items).toHaveLength(3);
    expect(draft.items[0]).toMatchObject({ quantity: 400, referenceUnitCost: 3 });
    expect(draft.items[1]).toMatchObject({ unit: 'FR', targetCapacity: 20, targetMeasureUnit: 'ML', itemNumber: '2' });
    expect(draft.sourceFile).toContain('158366-2/2027, 158366-3/2027');
  });

  it('leva itens sem CATMAT com a classe, uma linha por classe, sem inventar código', () => {
    const semCodigo = { codigoItemCatalogo: null, nomePdmMaterial: null, descricaoItemCatalogo: 'GARRAFAS E  JARROS', nomeClasseMaterial: 'GARRAFAS E JARROS', quantidadeItem: 0 };
    const draft = buildPcaPriceResearchDraft([pcaItem({ key: 'a', ...semCodigo }), pcaItem({ key: 'b', ...semCodigo }), pcaItem({ key: 'c' })], context);
    expect(draft.items).toHaveLength(2);
    expect(draft.items[0]).toMatchObject({ catalogCode: '', catalogClass: 'GARRAFAS E JARROS', quantity: 0 });
    expect(needsProductDescription(draft.items[0])).toBe(true);
    expect(needsProductDescription({ ...draft.items[0], description: 'Garrafa térmica 1 L' })).toBe(false);
    expect(needsProductDescription(draft.items[1])).toBe(false);
  });

  it('leva serviços sem definir a unidade comparada e só soma os de mesmo valor', () => {
    const stand = { tipoItem: 'S' as const, codigoItemCatalogo: '13099', nomePdmMaterial: null, descricaoItemCatalogo: 'LOCACAO DE STANDS', siglaUnidadeFornecimento: 'UN', nomeUnidadeFornecimento: 'UNIDADE', quantidadeItem: 10 };
    const draft = buildPcaPriceResearchDraft([
      pcaItem({ key: 'a', ...stand, valorUnitarioItem: 900 }),
      pcaItem({ key: 'b', ...stand, valorUnitarioItem: 900 }),
      pcaItem({ key: 'c', ...stand, valorUnitarioItem: 5000 }),
      pcaItem({ key: 'd', tipoItem: 'S', codigoItemCatalogo: null, nomePdmMaterial: null, descricaoItemCatalogo: 'SERVIÇOS DE FORNECIMENTO DE COMIDA', nomeClasseServico: 'SERVIÇOS DE FORNECIMENTO DE COMIDA', quantidadeItem: 0 }),
    ], context);
    expect(draft.items.map((item) => item.quantity)).toEqual([20, 10, 0]);
    expect(draft.items[0]).toMatchObject({ catalogType: 'service', catalogCode: '13099', referenceUnitCost: 900, targetCapacity: null, targetMeasureUnit: null });
    expect(draft.items[2]).toMatchObject({ catalogType: 'service', catalogCode: '', catalogClass: 'SERVIÇOS DE FORNECIMENTO DE COMIDA' });
    expect(needsProductDescription(draft.items[2])).toBe(true);
  });

  it('avisa quando preço de outros órgãos não é a referência principal', () => {
    const note = (description: string, unit = '', catalogType: 'service' | 'material' = 'service') => getServicePriceNote({ description, unit, catalogType });
    expect(note('OBRAS CIVIS PÚBLICAS ( CONSTRUÇÃO )')).toMatch(/engenharia/);
    expect(note('PRESTAÇÃO DE SERVIÇOS DE MOTORISTA')).toMatch(/IN 5\/2017/);
    expect(note('ENERGIA ELÉTRICA - FORNECIMENTO MERCADO REGULADO')).toMatch(/tarifa/);
    expect(note('BUFFET')).toBeNull();
    expect(note('MANUAL DE OBRAS', '', 'material')).toBeNull();
  });

  it('não inventa unidade quando o PCA não informa', () => {
    const draft = buildPcaPriceResearchDraft(
      [pcaItem({ siglaUnidadeFornecimento: null, nomeUnidadeFornecimento: null })],
      context,
    );
    expect(draft.items[0]).toMatchObject({ unit: '', targetCapacity: null, targetMeasureUnit: null });
  });

  it('ignora estado de navegação que não veio do PCA', () => {
    expect(readPcaPriceResearchDraft(null)).toBeNull();
    expect(readPcaPriceResearchDraft({ from: '/pca' })).toBeNull();
    const draft = buildPcaPriceResearchDraft([pcaItem({})], context);
    expect(readPcaPriceResearchDraft({ pcaPriceResearch: draft })).toEqual(draft);
  });
});

describe('comparablePrice (pesquisar-precos)', () => {
  const unidade = { unit: 'UN', targetCapacity: 1, targetMeasureUnit: 'UN' };

  it('trata capacidade 0 de unidade simples como 1 (formato real do Compras.gov.br)', () => {
    expect(comparablePrice(unidade, {
      precoUnitario: 74.02,
      siglaUnidadeFornecimento: 'UN',
      capacidadeUnidadeFornecimento: 0,
      siglaUnidadeMedida: null,
      nomeUnidadeMedida: null,
    })).toEqual({ price: 74.02, compatible: true });
  });

  it('mantém incompatível o pacote com medida e capacidade desconhecida', () => {
    expect(comparablePrice({ unit: 'KG', targetCapacity: 1, targetMeasureUnit: 'KG' }, {
      precoUnitario: 10,
      siglaUnidadeFornecimento: 'PCT',
      capacidadeUnidadeFornecimento: 0,
      siglaUnidadeMedida: 'KG',
    }).compatible).toBe(false);
  });

  it('converte a capacidade informada', () => {
    expect(comparablePrice({ unit: 'KG', targetCapacity: 1, targetMeasureUnit: 'KG' }, {
      precoUnitario: 10,
      siglaUnidadeFornecimento: 'PCT',
      capacidadeUnidadeFornecimento: 500,
      siglaUnidadeMedida: 'G',
    })).toEqual({ price: 20, compatible: true });
  });
});
