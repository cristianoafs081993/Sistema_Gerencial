// Serviços: o CATSER quase sempre tem muitos preços, mas mistura serviços e formas de cobrança
// (por pessoa, por posto, contrato inteiro). Aqui o código separa a unidade e escolhe as compras de
// texto mais próximo; quem diz se é o mesmo serviço é o Gemini ou a pessoa.
import { normalizeMeasure, type PackageOption } from './comparablePrice.ts';
import type { Row } from './similarMaterials.ts';

/** Compras por serviço enviadas para avaliação. */
export const MAX_SERVICE_OPTIONS = 20;
const MAX_PER_PURCHASE = 3;
/** Unidade rara (menos de 20% das compras) só vale se a pessoa escolher. */
const MIN_UNIT_SHARE = 0.2;

export type ServiceItem = {
  description: string;
  quantity: number;
  unit: string;
  targetMeasureUnit: string | null;
  referenceUnitCost?: number | null;
};

function clean(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalize(value: unknown) {
  return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

const GENERIC_WORDS = /^(SERVI|CONTR|EMPRE|PREST|ESPEC|REGIS|PRECO|EVENT|FUTUR|ATEND|NECES|OUTRA|OUTRO|COM|PARA|SEM|DOS|DAS|POR|QUE|UMA|PELO|PELA|TIPO|GERAL)/;

/** Começo das palavras, para "árbitro" e "arbitragem" contarem como a mesma coisa. */
function stems(value: unknown) {
  const words = normalize(value).split(' ').filter((word) => word.length > 2 || /^\d+$/.test(word));
  const specific = words.filter((word) => !GENERIC_WORDS.test(word));
  return new Set((specific.length > 0 ? specific : words).map((word) => word.slice(0, 5)));
}

/** Serviço usa só a unidade de medida; não há embalagem. */
export function serviceUnit(row: Row) {
  const unit = clean(row.siglaUnidadeMedida || row.nomeUnidadeMedida).toUpperCase();
  return unit === 'UNIDADE' ? 'UN' : unit;
}

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Formas de cobrança encontradas nas compras, da mais comum para a menos comum. */
export function serviceUnitOptions(rows: Row[]): PackageOption[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const unit = serviceUnit(row);
    if (unit && Number(row.precoUnitario) > 0) counts.set(unit, (counts.get(unit) ?? 0) + 1);
  }
  return [...counts]
    .map(([unit, count]) => ({ unit, capacity: 1, measureUnit: unit, count }))
    .sort((left, right) => right.count - left.count);
}

/**
 * Unidade a comparar: a que a pessoa escolheu; a do PCA, quando diz algo ("UN" não diz); senão, a de
 * preço mediano mais perto do valor do PCA. O valor do PCA só escolhe a unidade, nunca os preços.
 */
export function chooseServiceUnit(item: ServiceItem, rows: Row[], options: PackageOption[]): string {
  const find = (unit: string | null) => options.find((option) => unit && normalizeMeasure(option.unit) === normalizeMeasure(unit));
  const chosen = find(item.targetMeasureUnit);
  if (chosen) return chosen.unit;
  const informed = normalizeMeasure(item.unit) === 'UN' ? undefined : find(item.unit);
  if (informed) return informed.unit;

  const common = options.filter((option) => option.count >= options[0].count * MIN_UNIT_SHARE);
  const reference = item.referenceUnitCost ?? 0;
  if (common.length === 0 || reference <= 0) return options[0]?.unit ?? '';
  const distance = (unit: string) => {
    const price = median(rows.filter((row) => serviceUnit(row) === unit).map((row) => Number(row.precoUnitario)).filter((value) => value > 0));
    const gap = Math.abs(Math.log(price / reference));
    // O PCA costuma trazer o valor do ano inteiro; as compras por mês valem um doze avos dele.
    return isMonthlyUnit(unit) ? Math.min(gap, Math.abs(Math.log((price * 12) / reference))) : gap;
  };
  const byDistance = common.map((option) => ({ option, gap: distance(option.unit) })).sort((left, right) => left.gap - right.gap);
  const mostCommon = byDistance.find(({ option }) => option === common[0])!;
  // Só troca a unidade mais comum quando a diferença é clara (mais de 2 vezes).
  return mostCommon.gap - byDistance[0].gap > Math.log(2) ? byDistance[0].option.unit : mostCommon.option.unit;
}

export function isMonthlyUnit(unit: string) {
  return /(^MES$|\/M(ES)?$)/.test(normalize(unit).replace(/ /g, '/'));
}

/** O detalhe costuma repetir o nome do código antes do que interessa. */
function ownText(row: Row) {
  const detail = clean(row.descricaoDetalhadaItem);
  const name = normalize(row.descricaoItem);
  if (!name) return detail;
  let words = detail.split(' ');
  const nameLength = name.split(' ').length;
  for (let round = 0; round < 2; round += 1) {
    // As barras e hífens soltos do nome também contam como palavras no texto original.
    for (let size = nameLength; size <= Math.min(words.length, nameLength * 2); size += 1) {
      if (normalize(words.slice(0, size).join(' ')) === name) {
        words = words.slice(size);
        break;
      }
    }
  }
  return words.join(' ').replace(/^null\b/, '').replace(/^[\s\-:.,;/]+/, '');
}

/** `description` vai para o Gemini; `label` é o que a pessoa lê na lista de preços. */
export type ServicePurchase = { id: string; description: string; label: string; score: number; row: Row };

/** Compras do mesmo CATSER e da mesma unidade, das de texto e tamanho mais próximos para as menos. */
export function shortlistServices(item: ServiceItem, rows: Row[]): ServicePurchase[] {
  const wanted = stems(item.description);
  const unique = new Map<string, { row: Row; own: string }>();
  for (const row of rows) {
    const own = ownText(row);
    // Lotes iguais da mesma compra contam uma vez só.
    const key = `${row.idCompra}|${normalize(own)}|${row.precoUnitario}`;
    if (!unique.has(key)) unique.set(key, { row, own });
  }
  const perPurchase = new Map<string, number>();
  return [...unique.values()]
    .map(({ row, own }) => {
      const detail = stems(`${row.descricaoItem} ${own}`);
      const object = stems(row.objetoCompra);
      let points = 0;
      for (const stem of wanted) points += detail.has(stem) ? 1 : object.has(stem) ? 0.6 : 0;
      const score = wanted.size > 0 ? points / wanted.size : 0;
      const quantity = Number(row.quantidade) || 0;
      const closeness = quantity > 0 && item.quantity > 0 ? 1 / (1 + Math.abs(Math.log10(quantity / item.quantity))) : 0;
      // Quem só repetiu o nome do código não conta o que contratou: fica atrás de quem descreveu.
      const rank = score + (closeness * 0.3) + (own ? 0.1 : 0);
      return { row, own, score, rank };
    })
    .sort((left, right) => right.rank - left.rank)
    .filter(({ row }) => {
      const purchase = String(row.idCompra ?? '');
      const count = (perPurchase.get(purchase) ?? 0) + 1;
      perPurchase.set(purchase, count);
      return count <= MAX_PER_PURCHASE;
    })
    .slice(0, MAX_SERVICE_OPTIONS)
    .map(({ row, own, score }, index) => ({
      id: String(index + 1),
      score,
      row,
      label: own || clean(row.objetoCompra) || clean(row.descricaoItem),
      description: [
        own.slice(0, 350) || 'Sem detalhe além do nome do código',
        `Objeto da compra: ${clean(row.objetoCompra).slice(0, 250)}`,
        `Quantidade: ${Number(row.quantidade) || 0} ${serviceUnit(row)}`.trim(),
      ].join(' | '),
    }));
}
