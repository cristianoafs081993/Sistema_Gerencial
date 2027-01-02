export type ComparableItem = {
  unit: string;
  targetCapacity: number | null;
  targetMeasureUnit: string | null;
};

function numberOrNull(value: unknown) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * O Compras.gov.br devolve capacidade 0 quando a unidade de fornecimento é simples
 * (UN, KG, L...) e não traz unidade de medida. Nesse caso vale 1. Com unidade de medida
 * (ex.: PCT de KG com capacidade 0) o conteúdo é mesmo desconhecido, e o 0 é mantido.
 */
function supplyCapacity(row: Record<string, unknown>) {
  const capacity = numberOrNull(row.capacidadeUnidadeFornecimento);
  if (capacity === null) return 1;
  const hasMeasureUnit = Boolean(row.siglaUnidadeMedida || row.nomeUnidadeMedida);
  return capacity === 0 && !hasMeasureUnit ? 1 : capacity;
}

export function normalizeMeasure(value: unknown) {
  const normalized = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const aliases: Record<string, string> = {
    G: 'G', GR: 'G', GRAMA: 'G', GRAMAS: 'G',
    KG: 'KG', QUILO: 'KG', QUILOGRAMA: 'KG', QUILOGRAMAS: 'KG',
    ML: 'ML', MILILITRO: 'ML', MILILITROS: 'ML',
    L: 'L', LT: 'L', LITRO: 'L', LITROS: 'L',
    UN: 'UN', UND: 'UN', UNID: 'UN', UNIDADE: 'UN', UNIDADES: 'UN',
    H: 'H', HR: 'H', HORA: 'H', HORAS: 'H',
    PCT: 'PCT', PACOTE: 'PCT', PACOTES: 'PCT',
    CX: 'CX', CAIXA: 'CX', CAIXAS: 'CX',
    MES: 'MES', MESES: 'MES',
    DIA: 'DIA', DIAS: 'DIA',
    M: 'M', METRO: 'M', METROS: 'M',
    M2: 'M2', M3: 'M3',
    KIT: 'KIT', CONJUNTO: 'CJ', CJ: 'CJ',
    FR: 'FR', FRASCO: 'FR',
    GL: 'GL', GALAO: 'GL',
    RL: 'RL', RO: 'RL', ROLO: 'RL',
    RES: 'RES', RESMA: 'RES',
    PAR: 'PAR', LOTE: 'LOTE',
    SERVICO: 'SERVICO', SV: 'SERVICO',
  };
  return aliases[normalized] ?? normalized;
}

function measureScale(unit: string) {
  if (unit === 'G') return { dimension: 'mass', scale: 0.001 };
  if (unit === 'KG') return { dimension: 'mass', scale: 1 };
  if (unit === 'ML') return { dimension: 'volume', scale: 0.001 };
  if (unit === 'L') return { dimension: 'volume', scale: 1 };
  if (unit === 'UN') return { dimension: 'count', scale: 1 };
  if (unit === 'H') return { dimension: 'time', scale: 1 };
  return null;
}

/** Embalagens cujo conteúdo varia: "CX" sozinho não diz se são 50 ou 100 unidades. */
const PACKAGE_UNITS = new Set(['CX', 'PCT', 'EMB', 'FR', 'RL', 'FD', 'BOB', 'GL', 'POTE', 'GRR', 'TBO', 'BR', 'PC', 'LATA', 'SC', 'KIT', 'CJ']);
/** Peças inteiras: um tubo ou uma barra também aparece como "UN" nas compras. */
const PIECE_UNITS = new Set(['TBO', 'BR', 'PC', 'POTE', 'GRR']);

export type PackageOption = {
  unit: string;
  capacity: number;
  measureUnit: string;
  count: number;
};

function rowPackage(row: Record<string, unknown>): Omit<PackageOption, 'count'> | null {
  const unit = normalizeMeasure(row.siglaUnidadeFornecimento || row.nomeUnidadeFornecimento);
  if (!unit) return null;
  const measureUnit = normalizeMeasure(row.siglaUnidadeMedida || row.nomeUnidadeMedida);
  const capacity = numberOrNull(row.capacidadeUnidadeFornecimento) ?? 0;
  if (!measureUnit) return PACKAGE_UNITS.has(unit) ? null : { unit, capacity: 1, measureUnit: unit };
  return capacity > 0 ? { unit, capacity, measureUnit } : null;
}

/**
 * Embalagens encontradas nas compras do mesmo material, da mais comum para a menos comum.
 * Só vale para item com unidade de embalagem (ou sem unidade); nos demais, a unidade já basta.
 */
export function packageOptions(item: ComparableItem, rows: Array<Record<string, unknown>>): PackageOption[] {
  const unit = normalizeMeasure(item.unit);
  if (unit && !PACKAGE_UNITS.has(unit)) return [];
  const groups = new Map<string, PackageOption>();
  for (const row of rows) {
    const found = rowPackage(row);
    if (!found) continue;
    const isPiece = PIECE_UNITS.has(unit) && found.unit === 'UN' && found.measureUnit === 'UN' && found.capacity === 1;
    if (unit && found.unit !== unit && !isPiece) continue;
    const key = `${found.unit}|${found.capacity}|${found.measureUnit}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { ...found, count: 1 });
  }
  return [...groups.values()].sort((left, right) => right.count - left.count || left.capacity - right.capacity);
}

/** Item com a embalagem definida: a informada por quem pesquisa ou, na falta dela, a mais comum. */
export function withPackage<T extends ComparableItem>(item: T, options: PackageOption[]): T {
  if (options.length === 0 || (item.targetCapacity && item.targetMeasureUnit)) return item;
  const [chosen] = options;
  return { ...item, unit: item.unit || chosen.unit, targetCapacity: chosen.capacity, targetMeasureUnit: chosen.measureUnit };
}

export function comparablePrice(item: ComparableItem, row: Record<string, unknown>) {
  const originalPrice = numberOrNull(row.precoUnitario) ?? 0;
  const sourceCapacity = supplyCapacity(row);
  const sourceMeasure = normalizeMeasure(row.siglaUnidadeMedida || row.nomeUnidadeMedida || row.siglaUnidadeFornecimento);
  const targetCapacity = item.targetCapacity ?? 1;
  const targetMeasure = normalizeMeasure(item.targetMeasureUnit || item.unit);

  // Embalagem contada em unidades: caixa com 100 só se compara com caixa com 100. Converter pelo
  // número de peças engana, porque muitos órgãos lançam a caixa inteira como "UN".
  const targetPackage = normalizeMeasure(item.unit);
  if (PACKAGE_UNITS.has(targetPackage) && targetMeasure === 'UN' && targetCapacity > 1) {
    const sourcePackage = normalizeMeasure(row.siglaUnidadeFornecimento || row.nomeUnidadeFornecimento);
    return {
      price: originalPrice,
      compatible: sourcePackage === targetPackage && sourceMeasure === 'UN' && sourceCapacity === targetCapacity,
    };
  }

  if (sourceMeasure && targetMeasure && sourceMeasure === targetMeasure) {
    if (sourceCapacity <= 0 || targetCapacity <= 0) {
      return { price: originalPrice, compatible: false };
    }
    return {
      price: originalPrice * (targetCapacity / sourceCapacity),
      compatible: true,
    };
  }

  const source = measureScale(sourceMeasure);
  const target = measureScale(targetMeasure);

  if (source && target && source.dimension === target.dimension) {
    if (sourceCapacity <= 0 || targetCapacity <= 0) {
      return { price: originalPrice, compatible: false };
    }
    const sourceBaseAmount = sourceCapacity * source.scale;
    const targetBaseAmount = targetCapacity * target.scale;
    return {
      price: originalPrice * (targetBaseAmount / sourceBaseAmount),
      compatible: true,
    };
  }

  return { price: originalPrice, compatible: false };
}
