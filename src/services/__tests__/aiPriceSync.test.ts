import { describe, expect, it } from 'vitest';

import { planPriceUpdates, summarizePlans, type PriceRow } from '../../../supabase/functions/_shared/ai_price_sync';

const row = (id: string, input: number, output: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  id,
  input_usd_per_mtok: input,
  output_usd_per_mtok: output,
  litellm_key: id,
  litellm_tier: null,
  auto_update: true,
  price_source: 'oficial',
  ...extra,
});

const catalog = {
  igual: { input_cost_per_token: 0.0000001, output_cost_per_token: 0.0000004 },
  caiu: { input_cost_per_token: 0.00000008, output_cost_per_token: 0.0000003 },
  absurdo: { input_cost_per_token: 0.0001, output_cost_per_token: 0.0004 },
  zerado: { input_cost_per_token: 0, output_cost_per_token: 0 },
  lote: { input_cost_per_token: 0.0000001, output_cost_per_token: 0.0000004, input_cost_per_token_batches: 0.00000005, output_cost_per_token_batches: 0.0000002 },
};

describe('atualização automática de preços de IA', () => {
  it('aplica mudança plausível e guarda o preço anterior', () => {
    const [plan] = planPriceUpdates([row('caiu', 0.1, 0.4)], catalog);
    expect(plan).toEqual({ id: 'caiu', status: 'atualizado', input: 0.08, output: 0.3, previousInput: 0.1, previousOutput: 0.4 });
  });

  it('mantém o último preço quando a lista some, zera ou muda demais', () => {
    const plans = planPriceUpdates([row('sumiu', 0.1, 0.4), row('zerado', 0.1, 0.4), row('absurdo', 0.1, 0.4)], catalog);
    expect(plans.map((plan) => plan.status)).toEqual(['sem_fonte', 'sem_fonte', 'suspeito']);
  });

  it('respeita preço manual, variante em lote e preço sem mudança', () => {
    const plans = planPriceUpdates([
      row('igual', 0.1, 0.4),
      row('lote-row', 0.05, 0.2, { litellm_key: 'lote', litellm_tier: 'batches' }),
      row('manual', 0.4, 1.6, { price_source: 'manual' }),
      row('desligado', 0.4, 1.6, { auto_update: false }),
    ], catalog);
    expect(plans.map((plan) => plan.status)).toEqual(['sem_mudanca', 'sem_mudanca', 'ignorado', 'ignorado']);
    expect(summarizePlans(plans)).toEqual({ sem_mudanca: 2, ignorado: 2 });
  });
});
