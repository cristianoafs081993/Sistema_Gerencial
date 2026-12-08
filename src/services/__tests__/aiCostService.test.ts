import { describe, expect, it, vi } from 'vitest';

import { buildAiUsageRow, extractGeminiUsage, recordAiUsage } from '../../../supabase/functions/_shared/ai_usage';
import { featureLabel, groupCost, summarizeByModel, type AiCostSimulation } from '../aiCostService';

const price = (id: string, role: 'atual' | 'equivalente') => ({
  id,
  provider: 'x',
  model: id,
  label: id,
  role,
  input_usd_per_mtok: 0.1,
  output_usd_per_mtok: 0.4,
  tokens_per_pdf_page: 258,
  extra_usd_per_pdf_page: 0,
  notes: null,
  source_url: 'https://example.com',
  checked_at: '2026-12-07',
  price_source: 'oficial' as const,
  auto_update: true,
  last_synced_at: null,
  last_sync_status: null,
  sort_order: 1,
});

const row = (month: string, user: string, priceId: string, usd: number, basis: 'estimado' | 'medido' = 'estimado') => ({
  month,
  user_id: user,
  email: `${user}@ifrn.edu.br`,
  campus_uasg: '158366',
  price_id: priceId,
  basis,
  runs: 2,
  calls: 3,
  pages: 10,
  input_tokens: 1000,
  output_tokens: 100,
  usd,
});

const simulation: AiCostSimulation = {
  period: { from: '2026-09-01', to: '2026-11-30' },
  generated_at: '2026-12-07T00:00:00Z',
  scope: 'todos',
  prices: [price('lite', 'atual'), price('haiku', 'equivalente')],
  rows: [
    row('2026-09', 'a', 'lite', 0.5),
    row('2026-10', 'a', 'lite', 0.3, 'medido'),
    row('2026-10', 'b', 'lite', 0.2),
    row('2026-09', 'a', 'haiku', 2),
  ],
};

describe('aiCostService', () => {
  it('soma por modelo e tira a média pelos meses com uso', () => {
    const [lite, haiku] = summarizeByModel(simulation);
    expect(lite.usd).toBeCloseTo(1);
    expect(lite.months).toBe(2);
    expect(lite.monthlyUsd).toBeCloseTo(0.5);
    expect(lite.measuredShare).toBeCloseTo(0.3);
    expect(haiku.monthlyUsd).toBeCloseTo(2);
  });

  it('agrupa um modelo por usuário (maior custo primeiro) e por mês (em ordem)', () => {
    const byUser = groupCost(simulation, 'lite', 'user', (r) => r.email ?? '');
    expect(byUser.map((g) => [g.key, Number(g.usd.toFixed(2)), g.runs])).toEqual([['a', 0.8, 4], ['b', 0.2, 2]]);
    const byMonth = groupCost(simulation, 'lite', 'month', (r) => r.month);
    expect(byMonth.map((g) => g.key)).toEqual(['2026-09', '2026-10']);
    expect(groupCost(simulation, 'lite', 'campus', () => 'CN')[0].usd).toBeCloseTo(1);
  });

  it('agrupa por função, juntando as etapas da extração de PDF e contando chamadas', () => {
    const withFeatures: AiCostSimulation = {
      ...simulation,
      rows: [
        { ...row('2026-12', 'a', 'lite', 0.4), feature: undefined },
        { ...row('2026-12', 'a', 'lite', 0.1, 'medido'), feature: 'extracao_pdf_bloco' },
        { ...row('2026-12', 'b', 'lite', 0.3, 'medido'), feature: 'assistente_gerencial' },
      ],
    };
    const byFeature = groupCost(withFeatures, 'lite', 'feature', (r) => featureLabel(r.feature));
    expect(byFeature.map((g) => [g.label, Number(g.usd.toFixed(2)), g.calls])).toEqual([
      ['Extração de PDF do SUAP', 0.5, 6],
      ['Assistente gerencial', 0.3, 3],
    ]);
    expect(featureLabel('funcao_nova')).toBe('funcao nova');
  });
});

describe('registro de uso do Gemini', () => {
  const response = {
    usageMetadata: {
      promptTokenCount: 2100,
      candidatesTokenCount: 480,
      thoughtsTokenCount: 30,
      promptTokensDetails: [{ modality: 'TEXT', tokenCount: 810 }, { modality: 'DOCUMENT', tokenCount: 1290 }],
    },
  };

  it('lê tokens de entrada, saída, raciocínio e do PDF', () => {
    expect(extractGeminiUsage(response)).toEqual({ inputTokens: 2100, outputTokens: 480, thinkingTokens: 30, documentTokens: 1290 });
    expect(extractGeminiUsage({})).toBeNull();
  });

  it('monta a linha com usuário, extração e origem da chave', () => {
    const usage = extractGeminiUsage(response)!;
    expect(buildAiUsageRow({ userId: 'u1', jobId: 'j1', runId: 'r1', feature: 'extracao_pdf' }, 'google', 'gemini-2.5-flash-lite', usage))
      .toMatchObject({ user_id: 'u1', job_id: 'j1', run_id: 'r1', key_source: 'siages', input_tokens: 2100, document_tokens: 1290 });
  });

  it('nunca derruba a extração quando o registro falha', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = { from: () => ({ insert: () => Promise.reject(new Error('offline')) }) };
    await expect(recordAiUsage(failing, { feature: 'extracao_pdf' }, 'google', 'm', response)).resolves.toBeUndefined();
    const insert = vi.fn(() => Promise.resolve({ error: null }));
    await recordAiUsage({ from: () => ({ insert }) }, null, 'google', 'm', response);
    expect(insert).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
