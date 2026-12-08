import { supabase } from '@/lib/supabase';

// Contrato de public.get_ai_cost_simulation (migrations 20261208023339_ai_cost_simulation.sql
// e 20261208120000_ai_cost_simulation_by_feature.sql).
export type AiModelPrice = {
  id: string;
  provider: string;
  model: string;
  label: string;
  role: 'atual' | 'equivalente' | 'economico' | 'superior';
  input_usd_per_mtok: number;
  output_usd_per_mtok: number;
  tokens_per_pdf_page: number;
  extra_usd_per_pdf_page: number;
  notes: string | null;
  source_url: string;
  checked_at: string;
  price_source: 'oficial' | 'litellm' | 'manual';
  auto_update: boolean;
  last_synced_at: string | null;
  last_sync_status: string | null;
  sort_order: number;
};

export type AiCostRow = {
  month: string;
  user_id: string | null;
  email: string | null;
  campus_uasg: string;
  price_id: string;
  basis: 'estimado' | 'medido';
  /** Função do SIAGES que fez a chamada (ai_usage_events.feature). */
  feature?: string;
  runs: number;
  calls: number;
  pages: number;
  input_tokens: number;
  output_tokens: number;
  usd: number;
};

export type AiCostSimulation = {
  period: { from: string; to: string };
  generated_at: string;
  scope: 'todos' | 'proprio';
  prices: AiModelPrice[];
  rows: AiCostRow[];
};

/** Câmbio padrão: dólar comercial de fechamento em 3/12/2026. */
export const DEFAULT_USD_BRL = 5.68;

export const ROLE_LABELS: Record<AiModelPrice['role'], string> = {
  atual: 'Atual',
  equivalente: 'Equivalente',
  economico: 'Econômico',
  superior: 'Superior',
};

export async function fetchAiCostSimulation(from: string, to: string): Promise<AiCostSimulation> {
  const { data, error } = await supabase.rpc('get_ai_cost_simulation', { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  const result = data as AiCostSimulation;
  return {
    ...result,
    prices: (result.prices ?? []).map((price) => ({
      ...price,
      input_usd_per_mtok: Number(price.input_usd_per_mtok),
      output_usd_per_mtok: Number(price.output_usd_per_mtok),
      extra_usd_per_pdf_page: Number(price.extra_usd_per_pdf_page),
    })),
    rows: (result.rows ?? []).map((row) => ({ ...row, usd: Number(row.usd) })),
  };
}

/** Busca agora os preços mais recentes (o mesmo que o agendamento diário faz). Só o superadmin. */
export async function syncAiModelPrices(): Promise<Record<string, number>> {
  const { data, error } = await supabase.functions.invoke('sync-ai-model-prices', { body: {} });
  if (error) throw new Error(error.message);
  return (data as { summary?: Record<string, number> })?.summary ?? {};
}

export const PRICE_SOURCE_LABELS: Record<AiModelPrice['price_source'], string> = {
  oficial: 'página oficial',
  litellm: 'lista do LiteLLM',
  manual: 'manual',
};

/** Linha curta sobre de onde veio o preço e quando foi conferido. */
export function priceFreshness(price: AiModelPrice) {
  const date = price.checked_at.split('-').reverse().join('/');
  const automatic = price.auto_update ? 'atualizado todo dia' : 'sem atualização automática';
  return `Conferido em ${date}, ${automatic}`;
}

export type ModelSummary = {
  price: AiModelPrice;
  usd: number;
  monthlyUsd: number;
  months: number;
  measuredShare: number;
};

/** Total por modelo no período e a média por mês com uso. */
export function summarizeByModel(simulation: AiCostSimulation): ModelSummary[] {
  return simulation.prices.map((price) => {
    const rows = simulation.rows.filter((row) => row.price_id === price.id);
    const usd = rows.reduce((total, row) => total + row.usd, 0);
    const measured = rows.filter((row) => row.basis === 'medido').reduce((total, row) => total + row.usd, 0);
    const months = new Set(rows.map((row) => row.month)).size;
    return {
      price,
      usd,
      months,
      monthlyUsd: months ? usd / months : 0,
      measuredShare: usd ? measured / usd : 0,
    };
  });
}

/** Nome de cada função que usa IA. As três etapas da extração de PDF aparecem juntas. */
export const FEATURE_LABELS: Record<string, string> = {
  extracao_pdf: 'Extração de PDF do SUAP',
  extracao_pdf_bloco: 'Extração de PDF do SUAP',
  extracao_pdf_conferencia_notas: 'Extração de PDF do SUAP',
  conferencia_liquidacao: 'Conferência da liquidação',
  analise_prints_siafi: 'Análise de prints do SIAFI',
  revisao_documento_licitacao: 'Revisão de ETP e TR',
  extracao_bolsistas: 'Lista de bolsistas',
  assistente_gerencial: 'Assistente gerencial',
  pesquisa_precos_assistente: 'Pesquisa de preços no assistente',
  pesquisa_precos: 'Pesquisa de preços',
  embeddings_precos_referencia: 'Índice da base de preços',
  contrato_licitacao: 'Minuta de contrato',
  mapa_riscos_licitacao: 'Mapa de riscos',
  etp_comprasnet: 'ETP Compras.gov.br',
  etp_servicos_continuos: 'ETP de serviços contínuos',
  etp_texto_secao: 'Texto de seção do ETP',
  etp_sugestao_respostas: 'Sugestões para o ETP',
  termo_referencia_compras: 'Termo de referência',
  termo_referencia_sugestao_respostas: 'Sugestões para o TR',
};

export function featureLabel(feature: string | null | undefined) {
  const key = feature || 'extracao_pdf';
  return FEATURE_LABELS[key] ?? key.replace(/_/g, ' ');
}

export type GroupTotal = { key: string; label: string; usd: number; runs: number; calls: number; pages: number };

/** Soma de um modelo agrupada por usuário, campus, mês ou função. */
export function groupCost(
  simulation: AiCostSimulation,
  priceId: string,
  by: 'user' | 'campus' | 'month' | 'feature',
  labelFor: (row: AiCostRow) => string,
): GroupTotal[] {
  const groups = new Map<string, GroupTotal>();
  for (const row of simulation.rows) {
    if (row.price_id !== priceId) continue;
    const key = by === 'user'
      ? row.user_id ?? 'sem-usuario'
      : by === 'campus'
        ? row.campus_uasg
        : by === 'feature'
          ? featureLabel(row.feature)
          : row.month;
    const current = groups.get(key) ?? { key, label: labelFor(row), usd: 0, runs: 0, calls: 0, pages: 0 };
    current.usd += row.usd;
    current.runs += Number(row.runs) || 0;
    current.calls += Number(row.calls) || 0;
    current.pages += Number(row.pages) || 0;
    groups.set(key, current);
  }
  const list = Array.from(groups.values());
  return by === 'month' ? list.sort((a, b) => a.key.localeCompare(b.key)) : list.sort((a, b) => b.usd - a.usd);
}

export function formatUsd(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatBrl(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function monthLabel(month: string) {
  const [year, monthNumber] = month.split('-');
  return `${monthNumber}/${year}`;
}
