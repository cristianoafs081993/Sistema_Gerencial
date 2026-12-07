// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261208150000_ai_cost_simulation.sql'),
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
    for (const id of ['gemini-2.5-flash-lite', 'gpt-5.4-mini', 'gpt-5.4-nano', 'claude-haiku-5-5', 'claude-sonnet-5-5', 'mistral-ocr3-small4']) {
      expect(migrationSql).toContain(`('${id}',`);
    }
    expect(migrationSql).toContain("'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07'");
  });
});

describe('registro de tokens nas extrações de PDF', () => {
  it('grava o uso devolvido pelo Gemini em cada chamada do worker', () => {
    expect(sharedSource).toContain('await recordAiUsage(supabase, usageContext, "google", GEMINI_MODEL, response);');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf")');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf_bloco")');
    expect(workerSource).toContain('usageContextFor(job, "extracao_pdf_conferencia_notas")');
  });
});
