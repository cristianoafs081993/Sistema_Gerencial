// Atualização automática de public.ai_model_prices a partir da lista pública de preços do
// LiteLLM (model_prices_and_context_window.json). Lógica pura, testada no vitest.

export const LITELLM_PRICES_URL =
  "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";

/** Variação aceita sem revisão: um preço novo entre 1/5 e 5 vezes o atual. */
export const MAX_PRICE_RATIO = 5;

export type PriceRow = {
  id: string;
  input_usd_per_mtok: number | string;
  output_usd_per_mtok: number | string;
  litellm_key: string | null;
  litellm_tier: string | null;
  auto_update: boolean;
  price_source: string;
};

export type CatalogEntry = Record<string, unknown>;
export type Catalog = Record<string, CatalogEntry>;

export type PricePlan =
  | { id: string; status: "atualizado"; input: number; output: number; previousInput: number; previousOutput: number }
  | { id: string; status: "sem_mudanca" | "ignorado" | "sem_fonte" | "suspeito"; detail?: string };

const perMillion = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 1e6 * 1e6) / 1e6 : null;
};

const withinRatio = (next: number, current: number) => {
  if (current === 0) return next === 0;
  const ratio = next / current;
  return ratio >= 1 / MAX_PRICE_RATIO && ratio <= MAX_PRICE_RATIO;
};

/** Decide, modelo a modelo, o que muda. Nunca apaga um preço: sem fonte ou suspeito, mantém o atual. */
export function planPriceUpdates(rows: PriceRow[], catalog: Catalog): PricePlan[] {
  return rows.map((row): PricePlan => {
    if (!row.auto_update || row.price_source === "manual" || !row.litellm_key) {
      return { id: row.id, status: "ignorado" };
    }
    const entry = catalog[row.litellm_key];
    if (!entry || typeof entry !== "object") return { id: row.id, status: "sem_fonte", detail: "modelo fora da lista" };

    const suffix = row.litellm_tier ? `_${row.litellm_tier}` : "";
    const input = perMillion(entry[`input_cost_per_token${suffix}`]);
    const output = perMillion(entry[`output_cost_per_token${suffix}`]);
    if (input === null || output === null || (input === 0 && output === 0)) {
      return { id: row.id, status: "sem_fonte", detail: "preço ausente ou zerado na lista" };
    }

    const currentInput = Number(row.input_usd_per_mtok);
    const currentOutput = Number(row.output_usd_per_mtok);
    if (input === currentInput && output === currentOutput) return { id: row.id, status: "sem_mudanca" };
    if (!withinRatio(input, currentInput) || !withinRatio(output, currentOutput)) {
      return { id: row.id, status: "suspeito", detail: `lista diz ${input}/${output}, mantido ${currentInput}/${currentOutput}` };
    }
    return { id: row.id, status: "atualizado", input, output, previousInput: currentInput, previousOutput: currentOutput };
  });
}

export function summarizePlans(plans: PricePlan[]) {
  return plans.reduce<Record<string, number>>((summary, plan) => {
    summary[plan.status] = (summary[plan.status] ?? 0) + 1;
    return summary;
  }, {});
}
