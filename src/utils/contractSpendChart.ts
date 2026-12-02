import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/**
 * Monta o gráfico "Gasto mensal por contrato" do dashboard inicial.
 *
 * Regras combinadas com o usuário:
 * - uma linha por contrato (como o gráfico da aba de contratos), somando as faturas do mês;
 * - em "5 maiores" só entram contratos recorrentes (fatura em 3+ meses e nenhum mês com mais
 *   de 60% do total); repasses pontuais vão para "Outros";
 * - até 5 contratos em destaque; o restante vira "Outros" (cinza), que aparece na legenda
 *   e no tooltip mas não vira linha, para não achatar a escala dos 5 destacados;
 * - critérios: 5 maiores (padrão), favoritos do usuário e com fatura pendente;
 * - a cor acompanha o contrato, não a posição: ao trocar de critério, um contrato
 *   que já estava entre os 5 maiores mantém a cor.
 */

export type ContractSpendCriterion = 'maiores' | 'favoritos' | 'pendentes';

export const CONTRACT_SPEND_MAX_SERIES = 5;
export const CONTRACT_SPEND_OTHERS_KEY = 'outros';
export const CONTRACT_SPEND_OTHERS_COLOR = '#b4bcc8';
// Paleta categórica validada (ordem fixa, nunca ciclada); 5 slots + "Outros" em cinza.
export const CONTRACT_SPEND_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];

const EXECUTED_STATUSES = new Set(['pago', 'siafi apropriado']);

export type ContractSpendContrato = {
  id: string;
  numero: string;
  fornecedor_nome?: string | null;
  objeto?: string | null;
};

export type ContractSpendFatura = {
  contrato_api_id: string;
  data_emissao?: string | null;
  situacao?: string | null;
  valor_liquido?: number | string | null;
  valor_bruto?: number | string | null;
};

export type ContractSpendSeries = {
  contratoId: string;
  dataKey: string;
  numero: string;
  fornecedor: string;
  shortName: string;
  label: string;
  color: string;
  total: number;
  hasPending: boolean;
};

export type ContractSpendMonth = {
  name: string;
  monthKey: string;
  total: number;
  [dataKey: string]: string | number;
};

export type ContractSpendChart = {
  months: ContractSpendMonth[];
  series: ContractSpendSeries[];
  others: { count: number; total: number };
  total: number;
  /** Contratos com gasto no período (base de "Ver todos"). */
  contractsWithSpend: number;
  /** Quantos contratos atendem ao critério (pode passar de 5). */
  criterionMatches: number;
  /** Contratos de gasto pontual que ficaram fora de "5 maiores" e foram para Outros. */
  excludedOneOff: number;
};

/** Mínimo de meses com fatura para um contrato contar como recorrente em "5 maiores". */
export const CONTRACT_SPEND_MIN_RECURRING_MONTHS = 3;
/** Fatia máxima do total do contrato que um único mês pode ter para ainda contar como recorrente. */
export const CONTRACT_SPEND_MAX_SINGLE_MONTH_SHARE = 0.6;

const normalizeText = (value?: string | null) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

const toNumber = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export const getContractSpendValue = (fatura: Pick<ContractSpendFatura, 'valor_liquido' | 'valor_bruto'>) => {
  const liquido = toNumber(fatura.valor_liquido);
  return liquido > 0 ? liquido : toNumber(fatura.valor_bruto);
};

export const isContractSpendPending = (situacao?: string | null) => !EXECUTED_STATUSES.has(normalizeText(situacao));

const COMPANY_SUFFIXES =
  /\b(LTDA|LTDA\.|EIRELI|EPP|ME|S\/A|S\.A\.?|SA|S\/S|SOCIEDADE ANONIMA|LIMITADA|EMPRESA INDIVIDUAL)\b\.?/gi;
const NAME_STOPWORDS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', '-']);

/**
 * Nome curto do fornecedor para a legenda do celular: tira sufixos societários e
 * junta palavras até ter um nome reconhecível (~12 letras, no máximo 3 palavras).
 * "PRIME CONSULTORIA E ASSESSORIA EMPRESARIAL LTDA" -> "PRIME CONSULTORIA";
 * "J & J COMERCIO DE ALIMENTOS LTDA" -> "J & J COMERCIO".
 */
export const getContractShortName = (fornecedor?: string | null, fallback = 'Contrato') => {
  const cleaned = String(fornecedor ?? '')
    .replace(COMPANY_SUFFIXES, ' ')
    .replace(/[^\p{L}\p{N}&\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;

  const picked: string[] = [];
  for (const word of cleaned.split(' ')) {
    if (picked.length > 0 && NAME_STOPWORDS.has(word.toUpperCase())) continue;
    picked.push(word);
    const significant = picked.filter((item) => item !== '&');
    if (picked.join(' ').length >= 12 || significant.length === 3) break;
  }
  return picked.join(' ');
};

export const getContractSpendDataKey = (contratoId: string) => `c_${contratoId.replace(/[^a-zA-Z0-9]/g, '_')}`;

const monthKeyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const parseDate = (value?: string | null) => {
  if (!value) return null;
  const onlyDate = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value;
  const date = new Date(onlyDate);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Meses do período, limitados ao mês corrente, para que meses sem fatura apareçam zerados. */
const listMonths = (startDate: string, endDate: string, today: Date) => {
  const start = parseDate(startDate);
  const endRaw = parseDate(endDate);
  if (!start || !endRaw) return [];
  const end = endRaw > today ? today : endRaw;

  const months: Date[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= last && months.length < 36) {
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
};

export function buildContractSpendChart(
  contratos: ContractSpendContrato[],
  faturas: ContractSpendFatura[],
  options: {
    criterion: ContractSpendCriterion;
    favoriteIds?: ReadonlySet<string>;
    period: { startDate: string; endDate: string };
    today?: Date;
    maxSeries?: number;
  },
): ContractSpendChart {
  const today = options.today ?? new Date();
  const maxSeries = options.maxSeries ?? CONTRACT_SPEND_MAX_SERIES;
  const contratosById = new Map(contratos.map((contrato) => [contrato.id, contrato]));
  const periodStart = options.period.startDate;
  const periodEnd = options.period.endDate;

  const totals = new Map<string, number>();
  const pending = new Set<string>();
  const byMonth = new Map<string, Map<string, number>>();

  for (const fatura of faturas) {
    if (!contratosById.has(fatura.contrato_api_id)) continue;
    const day = String(fatura.data_emissao ?? '').slice(0, 10);
    if (!day || day < periodStart || day > periodEnd) continue;
    const date = parseDate(day);
    const value = getContractSpendValue(fatura);
    if (!date || value <= 0) continue;

    const key = monthKeyOf(date);
    const monthTotals = byMonth.get(key) ?? new Map<string, number>();
    monthTotals.set(fatura.contrato_api_id, (monthTotals.get(fatura.contrato_api_id) ?? 0) + value);
    byMonth.set(key, monthTotals);
    totals.set(fatura.contrato_api_id, (totals.get(fatura.contrato_api_id) ?? 0) + value);
    if (isContractSpendPending(fatura.situacao)) pending.add(fatura.contrato_api_id);
  }

  const ranked = Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id);

  // Em "5 maiores", repasses pontuais (ex.: R$ 2 mi à fundação de apoio num único mês)
  // achatariam a escala dos contratos contínuos: só entram contratos recorrentes.
  const monthlyByContract = new Map<string, number[]>();
  for (const monthTotals of byMonth.values()) {
    for (const [id, value] of monthTotals) {
      const list = monthlyByContract.get(id) ?? [];
      list.push(value);
      monthlyByContract.set(id, list);
    }
  }
  const isRecurring = (id: string) => {
    const values = monthlyByContract.get(id) ?? [];
    const total = totals.get(id) ?? 0;
    return (
      values.length >= CONTRACT_SPEND_MIN_RECURRING_MONTHS &&
      total > 0 &&
      Math.max(...values) / total <= CONTRACT_SPEND_MAX_SINGLE_MONTH_SHARE
    );
  };
  const recurring = ranked.filter(isRecurring);

  const matches = ranked.filter((id) => {
    if (options.criterion === 'favoritos') return options.favoriteIds?.has(id) ?? false;
    if (options.criterion === 'pendentes') return pending.has(id);
    return recurring.length === 0 || recurring.includes(id);
  });
  const highlighted = matches.slice(0, maxSeries);
  const lowestHighlighted = totals.get(highlighted[highlighted.length - 1] ?? '') ?? 0;
  const excludedOneOff =
    options.criterion === 'maiores' && recurring.length > 0
      ? ranked.filter((id) => !recurring.includes(id) && (totals.get(id) ?? 0) > lowestHighlighted).length
      : 0;

  // Cor estável: quem está entre os 5 maiores (recorrentes) leva a cor do seu posto; os demais
  // destacados pegam os slots livres, na ordem.
  const colorById = new Map<string, string>();
  (recurring.length > 0 ? recurring : ranked).slice(0, CONTRACT_SPEND_COLORS.length).forEach((id, index) => {
    if (highlighted.includes(id)) colorById.set(id, CONTRACT_SPEND_COLORS[index]);
  });
  const freeColors = CONTRACT_SPEND_COLORS.filter((color) => !Array.from(colorById.values()).includes(color));
  highlighted.forEach((id) => {
    if (!colorById.has(id)) colorById.set(id, freeColors.shift() ?? CONTRACT_SPEND_OTHERS_COLOR);
  });

  const series: ContractSpendSeries[] = highlighted.map((id) => {
    const contrato = contratosById.get(id)!;
    const fornecedor = contrato.fornecedor_nome?.trim() || contrato.objeto?.trim() || 'Fornecedor não informado';
    return {
      contratoId: id,
      dataKey: getContractSpendDataKey(id),
      numero: contrato.numero,
      fornecedor,
      shortName: getContractShortName(contrato.fornecedor_nome || contrato.objeto, contrato.numero),
      label: `${fornecedor} - ${contrato.numero}`,
      color: colorById.get(id)!,
      total: totals.get(id) ?? 0,
      hasPending: pending.has(id),
    };
  });

  const highlightedSet = new Set(highlighted);
  const monthDates = listMonths(periodStart, periodEnd, today);
  const monthKeys = new Set(monthDates.map(monthKeyOf));
  for (const key of byMonth.keys()) {
    if (!monthKeys.has(key)) {
      monthKeys.add(key);
      const [year, month] = key.split('-').map(Number);
      monthDates.push(new Date(year, month - 1, 1));
    }
  }
  monthDates.sort((a, b) => a.getTime() - b.getTime());

  const months: ContractSpendMonth[] = monthDates.map((date) => {
    const key = monthKeyOf(date);
    const monthTotals = byMonth.get(key) ?? new Map<string, number>();
    const point: ContractSpendMonth = {
      name: format(date, 'MMM', { locale: ptBR }).replace('.', ''),
      monthKey: key,
      total: 0,
      [CONTRACT_SPEND_OTHERS_KEY]: 0,
    };
    for (const serie of series) point[serie.dataKey] = 0;
    for (const [id, value] of monthTotals) {
      const dataKey = highlightedSet.has(id) ? getContractSpendDataKey(id) : CONTRACT_SPEND_OTHERS_KEY;
      point[dataKey] = Number(point[dataKey] ?? 0) + value;
      point.total += value;
    }
    return point;
  });

  // Mês corrente ainda sem fatura emitida: não desenhar uma queda para zero que é só atraso de emissão.
  const lastMonth = months[months.length - 1];
  if (lastMonth && lastMonth.monthKey === monthKeyOf(today) && lastMonth.total === 0) months.pop();

  const total = Array.from(totals.values()).reduce((sum, value) => sum + value, 0);
  const othersTotal = total - series.reduce((sum, serie) => sum + serie.total, 0);

  return {
    months,
    series,
    others: { count: ranked.length - series.length, total: Math.max(0, othersTotal) },
    total,
    contractsWithSpend: ranked.length,
    criterionMatches: matches.length,
    excludedOneOff,
  };
}
