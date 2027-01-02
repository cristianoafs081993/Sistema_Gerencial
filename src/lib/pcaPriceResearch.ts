import type { PcaItem } from '@/lib/pcaCompras';
import { inferTargetMeasure, type PriceResearchItem } from '@/lib/priceResearch';

/** Itens do PCA levados para a tela de Pesquisa de Preços pelo estado da navegação. */
export type PcaPriceResearchDraft = {
  kind: 'pca-price-research';
  objectDescription: string;
  institutionUnit: string;
  sourceFile: string;
  items: PriceResearchItem[];
};

function hasCatmat(item: PcaItem) {
  return /^\d{4,9}$/.test(item.codigoItemCatalogo ?? '');
}

/** Motivo que impede levar o item para a pesquisa de preços; null quando pode ser levado. */
export function getPcaItemPriceResearchBlock(item: PcaItem): string | null {
  if (item.tipoItem !== 'M') return 'Só materiais por enquanto';
  // Sem CATMAT o PCA quase nunca traz quantidade; produto e quantidade são completados na pesquisa.
  if (!hasCatmat(item)) return null;
  if (!item.quantidadeItem || item.quantidadeItem <= 0) return 'Sem quantidade no PCA';
  return null;
}

function cleanText(value: string | null | undefined) {
  return String(value ?? '').replace(/"/g, '').replace(/\s+/g, ' ').trim();
}

/** O PCA muitas vezes descreve só os atributos ("TIPO: REFINADO"); o PDM traz o nome do material. */
function describeItem(item: PcaItem) {
  const pdm = cleanText(item.nomePdmMaterial);
  const description = cleanText(item.descricaoItemCatalogo);
  if (!description) return pdm || (hasCatmat(item) ? `CATMAT ${item.codigoItemCatalogo}` : cleanText(item.nomeClasseMaterial));
  if (!pdm || description.toLowerCase().startsWith(pdm.toLowerCase())) return description;
  return `${pdm}, ${description}`;
}

function uniqueTexts(values: Array<string | null | undefined>) {
  const byKey = new Map<string, string>();
  for (const value of values) {
    const text = cleanText(value);
    if (text && !byKey.has(text.toLowerCase())) byKey.set(text.toLowerCase(), text);
  }
  return Array.from(byKey.values());
}

/**
 * Monta o rascunho da pesquisa. Itens com o mesmo CATMAT e a mesma unidade viram uma linha só,
 * com as quantidades somadas; o custo de referência é a média ponderada do PCA. Sem CATMAT, a linha é uma por classe.
 */
export function buildPcaPriceResearchDraft(
  selected: PcaItem[],
  context: { ano: number; campusNome: string; codigoUasg: string },
): PcaPriceResearchDraft {
  const eligible = selected.filter((item) => getPcaItemPriceResearchBlock(item) === null);
  const groups = new Map<string, PcaItem[]>();
  for (const item of eligible) {
    const key = !hasCatmat(item) ? `sem-catmat|${describeItem(item)}|${cleanText(item.nomeClasseMaterial)}` : `${item.codigoItemCatalogo}|${cleanText(item.siglaUnidadeFornecimento).toUpperCase()}|${cleanText(item.nomeUnidadeFornecimento).match(/\d.*/)?.[0] ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  const items = Array.from(groups.values()).map((group, index): PriceResearchItem => {
    const first = group[0];
    const unit = cleanText(first.siglaUnidadeFornecimento).toUpperCase();
    const measure = inferTargetMeasure(cleanText(first.nomeUnidadeFornecimento), unit);
    const priced = group.filter((item) => (item.valorUnitarioItem ?? 0) > 0);
    const pricedQuantity = priced.reduce((total, item) => total + (item.quantidadeItem ?? 0), 0);
    const pricedTotal = priced.reduce((total, item) => total + (item.quantidadeItem ?? 0) * (item.valorUnitarioItem ?? 0), 0);

    return {
      localId: `pca-${first.key}`,
      itemNumber: String(index + 1),
      description: describeItem(first),
      catalogType: 'material',
      catalogCode: hasCatmat(first) ? first.codigoItemCatalogo ?? '' : '',
      ...(!hasCatmat(first) && { catalogClass: cleanText(first.nomeClasseMaterial) || undefined }),
      quantity: group.reduce((total, item) => total + (item.quantidadeItem ?? 0), 0),
      unit,
      targetCapacity: measure.capacity,
      targetMeasureUnit: measure.measureUnit,
      referenceUnitCost: pricedQuantity > 0 ? Math.round((pricedTotal / pricedQuantity) * 10000) / 10000 : null,
      candidates: [],
      searchStatus: 'idle',
      catalogMatchStatus: 'idle',
      catalogSuggestions: [],
    };
  });

  const contratacoes = uniqueTexts(
    eligible.map((item) => item.grupoContratacaoCodigo ?? (item.numeroArtefato > 0 ? item.descricaoArtefato : null)),
  );

  return {
    kind: 'pca-price-research',
    objectDescription: uniqueTexts(
      eligible.map((item) => item.tituloProjetoCompra ?? item.grupoContratacaoNome ?? item.descricaoObjetoDfd),
    ).join('; '),
    institutionUnit: context.campusNome === 'Reitoria' ? 'Reitoria' : `Campus ${context.campusNome}`,
    sourceFile: [
      `PCA ${context.ano} (UASG ${context.codigoUasg})`,
      contratacoes.length > 0 ? `contratação ${contratacoes.join(', ')}` : null,
    ].filter(Boolean).join(' - '),
    items,
  };
}

/** Lê o rascunho do estado da navegação; devolve null para qualquer outro conteúdo. */
export function readPcaPriceResearchDraft(state: unknown): PcaPriceResearchDraft | null {
  const draft = (state as { pcaPriceResearch?: PcaPriceResearchDraft } | null)?.pcaPriceResearch;
  if (draft?.kind !== 'pca-price-research' || !Array.isArray(draft.items) || draft.items.length === 0) return null;
  return draft;
}

/** O PCA só informou a classe: falta alguém dizer qual é o produto. */
export function needsProductDescription(item: PriceResearchItem) {
  return !item.catalogCode && Boolean(item.catalogClass)
    && cleanText(item.description).toLowerCase() === item.catalogClass?.toLowerCase();
}
