// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261208023339_ai_cost_simulation.sql'),
  'utf8',
);
const workerSource = readFileSync(join(process.cwd(), 'supabase/functions/process-pdf-worker/index.ts'), 'utf8');
const sharedSource = readFileSync(join(process.cwd(), 'supabase/functions/_shared/process_pdf_shared.ts'), 'utf8');

describe('migration da simulação de custo da IA', () => {
  it('protege preços e uso medido com RLS', () => {
    expect(migrationSql).toContain('alter table public.ai_model_prices enable row level security;');
    expect(migrationSql).toContain('alter table public.ai_usage_events enable row level security;');
    expect(migrationSql).toContain('using (public.is_superadmin_jwt() or user_id = (select auth.uid()));');
    expect(migrationSql).toContain('for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());');
    // uso medido só é gravado pelo service role: nenhuma política de insert para authenticated
    expect(migrationSql).not.toMatch(/on public\.ai_usage_events\s+for (insert|all)/);
  });

  it('só o superadmin vê todos; os demais veem o próprio uso', () => {
    expect(migrationSql).toContain('v_all boolean := public.is_superadmin_jwt();');
    expect(migrationSql).toContain('and (v_all or r.tenant_id = v_uid)');
    expect(migrationSql).toContain('and (v_all or e.user_id = v_uid)');
    expect(migrationSql).toContain('grant execute on function public.get_ai_cost_simulation(date, date) to authenticated;');
    expect(migrationSql).toContain('revoke all on function public.get_ai_cost_simulation(date, date) from public, anon;');
  });

  it('não conta duas vezes extrações que já têm uso medido', () => {
    expect(migrationSql).toContain('and r.id not in (select run_id from measured_runs)');
  });

  it('semeia o modelo atual e alternativas de cada provedor com fonte e data', () => {
    for (const id of [
      'gemini-2.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-pro', 'gpt-5.4-mini', 'gpt-5.4-nano', 'claude-haiku-5-5',
      'claude-sonnet-5-5', 'mistral-ocr3-small4', 'amazon-nova-lite', 'amazon-nova-2-lite', 'deepseek-flash-ocr',
      'qwen3.7-plus', 'kimi-k3.1-pro', 'glm-ocr-5.3-flash',
    ]) {
      expect(migrationSql).toContain(`('${id}',`);
    }
    expect(migrationSql).toContain("'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07'");
  });
});

describe('atualização diária dos preços', () => {
  it('guarda histórico e agenda a atualização com segredo do Vault', () => {
    expect(migrationSql).toContain('create table if not exists public.ai_model_price_history');
    expect(migrationSql).toContain("perform vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'ai_price_sync_secret'");
    expect(migrationSql).toContain("select cron.schedule('ai-price-sync-daily','23 9 * * *','select public.dispatch_ai_price_sync();');");
    expect(migrationSql).toContain('revoke all on function public.validate_ai_price_sync_secret(text) from public,anon,authenticated;');
    expect(migrationSql).toContain('update public.ai_model_prices set auto_update = false where litellm_key is null;');
  });
});

describe('registro de tokens nas extrações de PDF', () => {
  it('grava o uso devolvido pelo Gemini em cada chamada do worker', () => {
    expect(sharedSource).toContain('await recordAiUsage(supabase, usageWithKeySource, "google", GEMINI_MODEL, response);');
    expect(sharedSource).toContain('keySource: geminiApiKey === GEMINI_API_KEY ? "siages" as const : "usuario" as const');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf")');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf_bloco")');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf_conferencia_notas")');
  });
});
