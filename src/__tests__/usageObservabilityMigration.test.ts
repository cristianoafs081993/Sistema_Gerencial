// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Execução real em PGlite: scripts/test-usage-observability-db.mjs.
const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261130120000_usage_observability.sql'),
  'utf8',
);

describe('migration de observabilidade de uso', () => {
  it('guarda agregados diarios e so le para o superadmin', () => {
    for (const table of ['usage_sessions', 'usage_screen_daily', 'usage_feature_daily', 'usage_error_events']) {
      expect(migrationSql).toContain(`alter table public.${table} enable row level security;`);
      expect(migrationSql).toContain(`on public.${table}\n  for select to authenticated using (public.is_superadmin_jwt());`);
    }
    expect(migrationSql).toContain('primary key (usage_date, user_id, screen_id)');
    expect(migrationSql).toContain('primary key (usage_date, user_id, source, kind, name, context)');
  });

  it('grava so pela RPC autenticada, com tetos contra abuso', () => {
    expect(migrationSql).toContain('grant execute on function public.record_usage_batch(jsonb) to authenticated;');
    expect(migrationSql).toContain("raise exception 'Sessão expirada.' using errcode = '42501';");
    expect(migrationSql).toContain('where s.user_id = v_uid;');
    expect(migrationSql).toContain('exit when v_recent_errors >= 60;');
    expect(migrationSql).toContain("v_campus := public.current_user_campus_uasg();");
  });

  it('preenche o IP da trilha de auditoria e agenda a manutencao diaria', () => {
    expect(migrationSql).toContain("current_setting('request.headers', true)");
    expect(migrationSql).toContain('before insert on public.audit_log');
    expect(migrationSql).toContain("cron.schedule('maintain-usage-observability-daily', '25 6 * * *'");
    expect(migrationSql).toContain("delete from public.usage_error_events where occurred_at < now() - interval '90 days';");
  });

  it('relatorio restrito ao superadmin', () => {
    expect(migrationSql).toContain("raise exception 'Apenas o superadmin pode ver o relatório de uso.' using errcode = '42501';");
    expect(migrationSql).toContain('grant execute on function public.get_usage_report(date, date) to authenticated;');
  });
});
