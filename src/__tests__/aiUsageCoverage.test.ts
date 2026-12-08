// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const functionsDir = join(process.cwd(), 'supabase/functions');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('_test.ts') ? [path] : [];
  });
}

const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261208120000_ai_cost_simulation_by_feature.sql'),
  'utf8',
);

describe('registro de uso de todas as funções de IA', () => {
  it('toda chamada ao Gemini registra os tokens usados', () => {
    const callers = sourceFiles(functionsDir).filter((path) => readFileSync(path, 'utf8').includes('generativelanguage.googleapis.com'));
    expect(callers.length).toBeGreaterThan(10);
    const missing = callers.filter((path) => {
      const source = readFileSync(path, 'utf8');
      return !/logGeminiUsage|logEmbeddingUsage|recordAiUsage|onUsage|reportUsage/.test(source);
    });
    expect(missing).toEqual([]);
  });

  it('a simulação devolve a função de cada linha', () => {
    expect(migrationSql).toContain("'feature', c.feature,");
    expect(migrationSql).toContain("'extracao_pdf'::text as feature");
    expect(migrationSql).toContain('select e.user_id, e.campus_uasg, e.run_id, e.feature,');
    expect(migrationSql).toContain('and (v_all or e.user_id = v_uid)');
    expect(migrationSql).toContain('revoke all on function public.get_ai_cost_simulation(date, date) from public, anon;');
  });
});
