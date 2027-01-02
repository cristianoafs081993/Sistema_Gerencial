import {
  filterPriceResearchCandidates,
  type PriceResearchCandidate,
  type PriceResearchCatalogType,
  type PriceResearchItem,
  type PriceResearchSearchFilters,
} from '@/lib/priceResearch';
import { calculateIndexFactor, type InflationIndexType } from '@/lib/monetaryAdjustment';
import type { AtaVigenteMatch } from '@/services/atasRegistroPrecos';

export const WORKBENCH_UNIT_OPTIONS = [
  'UN', 'PCT', 'CX', 'L', 'ML', 'KG', 'G', 'M', 'M2', 'M3', 'KM',
  'H', 'MES', 'DIA', 'KIT', 'RES', 'RL', 'FL', 'PAR', 'DOZ',
  'SERVICO', 'CJ', 'GL', 'FR', 'AMP', 'TUBO', 'LOTE',
] as const;

export const WORKBENCH_UF_OPTIONS = [
  'RN', 'PB', 'PE', 'CE', 'AL', 'SE', 'BA', 'MA', 'PI',
  'AC', 'AM', 'AP', 'DF', 'ES', 'GO', 'MG', 'MS', 'MT',
  'PA', 'PR', 'RJ', 'RO', 'RR', 'RS', 'SC', 'SP', 'TO',
] as const;

export const OUTLIER_JUSTIFICATION_PRESETS = [
  'Preço excessivamente elevado (>25% acima da mediana — IN SEGES/ME 65/2021, art. 6º, § 3º).',
  'Preço manifestamente inexequível (<25% abaixo da mediana — IN SEGES/ME 65/2021, art. 6º, § 3º).',
  'Especificação técnica ou marca divergente do objeto demandado.',
  'Unidade de fornecimento ou embalagem não comparável ao item pesquisado.',
  'Quantidade contratada em escala incompatível com a demanda da instituição.',
] as const;

export type SourceIncisoInfo = {
  inciso: 'I' | 'II' | 'III' | 'IV';
  shortLabel: string;
  badgeClass: string;
};

export function classifySourceInciso(candidate: PriceResearchCandidate): SourceIncisoInfo {
  if (candidate.sourceType === 'compras_gov_precos') {
    return {
      inciso: 'I',
      shortLabel: 'Inciso I · Oficial',
      badgeClass: 'border-primary/25 bg-primary/10 text-primary',
    };
  }
  if (candidate.sourceType === 'ata_ifrn') {
    return {
      inciso: 'II',
      shortLabel: 'Inciso II · Ata IFRN',
      badgeClass: 'border-info/30 bg-info/10 text-info',
    };
  }
  if (candidate.sourceType === 'custom') {
    return {
      inciso: 'IV',
      shortLabel: 'Inciso IV · Fornecedor',
      badgeClass: 'border-warning/35 bg-warning/10 text-warning',
    };
  }
  return {
    inciso: 'III',
    shortLabel: `Inciso III · ${candidate.sourceLabel || 'Internet'}`,
    badgeClass: 'border-border bg-muted text-foreground',
  };
}

export type WorkbenchInlineFilters = {
  uf: string;
  periodMonths: 'all' | '6' | '12' | '18';
  unit: string;
  priceMin: string;
  priceMax: string;
  agencyQuery: string;
  onlyUnitCompatible: boolean;
};

export const EMPTY_INLINE_FILTERS: WorkbenchInlineFilters = {
  uf: '',
  periodMonths: 'all',
  unit: '',
  priceMin: '',
  priceMax: '',
  agencyQuery: '',
  onlyUnitCompatible: false,
};

export function createBlankResearchItem(
  itemNumber: string,
  overrides: Partial<PriceResearchItem> = {},
): PriceResearchItem {
  const randomPart = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    localId: `item-${randomPart}`,
    itemNumber,
    description: '',
    catalogType: 'material',
    catalogCode: '',
    quantity: 1,
    unit: 'UN',
    targetCapacity: null,
    targetMeasureUnit: null,
    referenceUnitCost: null,
    candidates: [],
    searchStatus: 'idle',
    catalogMatchStatus: 'idle',
    catalogSuggestions: [],
    ...overrides,
  };
}

export function detectQueryKind(rawQuery: string): {
  isCatalogCode: boolean;
  cleanCode: string;
  cleanText: string;
} {
  const trimmed = rawQuery.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  const isCatalogCode = /^\d{4,9}$/.test(trimmed);
  return {
    isCatalogCode,
    cleanCode: isCatalogCode ? digitsOnly : '',
    cleanText: isCatalogCode ? '' : trimmed,
  };
}

export function formatCurrencyBrl(value: number): string {
  return Number.isFinite(value)
    ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : 'R$ 0,00';
}

export function formatShortDate(value?: string | null): string {
  if (!value) return '-';
  const date = new Date(value.length <= 10 ? `${value.slice(0, 10)}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('pt-BR');
}

export function computeDeviationPct(price: number, referencePrice: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(referencePrice) || referencePrice <= 0) return 0;
  return ((price - referencePrice) / referencePrice) * 100;
}

export type OutlierLevel = 'normal' | 'high' | 'low';

export function detectOutlierLevel(price: number, medianPrice: number): OutlierLevel {
  if (medianPrice <= 0 || price <= 0) return 'normal';
  const dev = computeDeviationPct(price, medianPrice);
  if (dev > 25) return 'high';
  if (dev < -25) return 'low';
  return 'normal';
}

export function extractUniqueUnits(candidates: PriceResearchCandidate[]): Array<{ unit: string; count: number }> {
  const counts = new Map<string, number>();
  for (const c of candidates) {
    const label = (c.originalUnitLabel || 'UN').trim().toUpperCase();
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([unit, count]) => ({ unit, count }))
    .sort((a, b) => b.count - a.count);
}

export function extractUniqueUfs(candidates: PriceResearchCandidate[]): string[] {
  const set = new Set<string>();
  for (const c of candidates) {
    const uf = (c.state || '').trim().toUpperCase();
    if (uf.length === 2) set.add(uf);
  }
  return Array.from(set).sort();
}

export function filterWorkbenchResults(
  candidates: PriceResearchCandidate[],
  inline: WorkbenchInlineFilters,
  advanced: PriceResearchSearchFilters = {},
): PriceResearchCandidate[] {
  const afterAdvanced = filterPriceResearchCandidates(candidates, advanced);
  const now = new Date();
  const minPrice = inline.priceMin.trim() ? Number(inline.priceMin.replace(',', '.')) : null;
  const maxPrice = inline.priceMax.trim() ? Number(inline.priceMax.replace(',', '.')) : null;
  const agencyNeedle = inline.agencyQuery.trim().toLowerCase();

  return afterAdvanced.filter((candidate) => {
    if (inline.uf && (candidate.state || '').toUpperCase() !== inline.uf.toUpperCase()) {
      return false;
    }
    if (inline.unit) {
      const candUnit = (candidate.originalUnitLabel || '').trim().toUpperCase();
      if (candUnit !== inline.unit.trim().toUpperCase()) return false;
    }
    if (inline.onlyUnitCompatible && !candidate.unitCompatible) {
      return false;
    }
    const effectivePrice = candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice;
    if (minPrice !== null && Number.isFinite(minPrice) && effectivePrice < minPrice) {
      return false;
    }
    if (maxPrice !== null && Number.isFinite(maxPrice) && effectivePrice > maxPrice) {
      return false;
    }
    if (inline.periodMonths !== 'all') {
      const rawDate = candidate.resultDate || candidate.purchaseDate;
      if (rawDate) {
        const dt = new Date(`${rawDate.slice(0, 10)}T12:00:00`);
        if (!Number.isNaN(dt.getTime())) {
          const months = Number(inline.periodMonths);
          const cutoff = new Date(now);
          cutoff.setMonth(cutoff.getMonth() - months);
          if (dt < cutoff) return false;
        }
      }
    }
    if (agencyNeedle) {
      const haystack = [
        candidate.agencyName,
        candidate.agencyCode,
        candidate.supplierName,
        candidate.municipality,
        candidate.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(agencyNeedle)) return false;
    }
    return true;
  });
}

export function buildAtaVigenteCandidate(ata: AtaVigenteMatch): PriceResearchCandidate {
  const unitPrice = ata.valorUnitario ?? 0;
  return {
    id: `ata-ifrn-${ata.ataKey}-${ata.numeroItem}`,
    sourceType: 'ata_ifrn',
    sourceLabel: `Ata IFRN ${ata.numeroAta}`,
    sourceUrl: '/atas-registro-precos',
    purchaseId: ata.numeroCompra && ata.anoCompra ? `${ata.numeroCompra}/${ata.anoCompra}` : ata.numeroAta,
    purchaseItemId: ata.numeroItem,
    purchaseDate: ata.dataVigenciaInicial,
    resultDate: ata.dataVigenciaInicial,
    supplierDocument: ata.fornecedorNi,
    supplierName: ata.fornecedorNome || 'Fornecedor da Ata IFRN',
    agencyCode: ata.unidadeGerenciadoraCodigo,
    agencyName: ata.unidadeGerenciadoraNome || `IFRN (${ata.unidadeGerenciadoraCodigo})`,
    state: 'RN',
    municipality: null,
    description: ata.descricaoItem,
    detailedDescription: ata.objeto,
    brand: null,
    quantity: ata.quantidadeHomologada,
    originalUnitPrice: unitPrice,
    comparableUnitPrice: unitPrice,
    originalUnitLabel: 'UN',
    unitCompatible: true,
    aiScore: 100,
    aiReason: `Preço homologado em Ata vigente no IFRN (vigência até ${formatShortDate(ata.dataVigenciaFinal)})`,
    selected: true,
    exclusionReason: '',
    rawData: {
      ataKey: ata.ataKey,
      numeroAta: ata.numeroAta,
      codigoItem: ata.codigoItem,
      dataVigenciaFinal: ata.dataVigenciaFinal,
    },
  };
}

export function applyMonetaryAdjustmentToItem(
  item: PriceResearchItem,
  enabled: boolean,
  index: InflationIndexType | 'manual',
  manualRateStr: string,
  targetDate: string,
): PriceResearchItem {
  if (!enabled) {
    return {
      ...item,
      candidates: item.candidates.map((c) => ({
        ...c,
        monetaryAdjustmentEnabled: false,
        monetaryAdjustmentIndex: undefined,
        monetaryAdjustmentFactor: undefined,
        monetaryAdjustmentManualRate: undefined,
        monetaryAdjustedPrice: undefined,
      })),
    };
  }

  const parsedManual = Number(manualRateStr.replace(',', '.')) || 0;
  return {
    ...item,
    candidates: item.candidates.map((candidate) => {
      const basePrice = candidate.comparableUnitPrice;
      if (index === 'manual') {
        const factor = 1 + parsedManual / 100;
        return {
          ...candidate,
          monetaryAdjustmentEnabled: true,
          monetaryAdjustmentIndex: 'manual',
          monetaryAdjustmentFactor: factor,
          monetaryAdjustmentManualRate: parsedManual,
          monetaryAdjustedPrice: Number((basePrice * factor).toFixed(4)),
        };
      }
      const originDate = candidate.resultDate || candidate.purchaseDate || targetDate;
      const computedFactor = calculateIndexFactor(index, originDate, targetDate);
      const factor = computedFactor ?? 1;
      return {
        ...candidate,
        monetaryAdjustmentEnabled: true,
        monetaryAdjustmentIndex: index,
        monetaryAdjustmentFactor: factor,
        monetaryAdjustmentManualRate: undefined,
        monetaryAdjustedPrice: Number((basePrice * factor).toFixed(4)),
      };
    }),
  };
}

export function inferCatalogTypeFromText(text: string): PriceResearchCatalogType {
  const normalized = text.toLowerCase();
  if (/(servi[cç]o|manuten[cç][aã]o|loca[cç][aã]o|limpeza|vigil[aâ]ncia|contrata[cç][aã]o de|instala[cç][aã]o)/.test(normalized)) {
    return 'service';
  }
  return 'material';
}

export function resolveDirectPncpUrl(candidate: PriceResearchCandidate): string | null {
  const rawUrl = candidate.pncpSearchUrl || candidate.sourceUrl;
  if (!rawUrl || rawUrl.startsWith('/')) return null;
  const purchaseId = candidate.purchaseId || '';
  const pncpMatch = purchaseId.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
  if (pncpMatch) {
    return `https://pncp.gov.br/app/editais/${pncpMatch[1]}/${pncpMatch[3]}/${parseInt(pncpMatch[2], 10)}`;
  }
  return rawUrl;
}
