// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261215111214_expirar_fila_extracao_2_dias.sql'),
  'utf8',
);

describe('validade da fila de leitura de PDF', () => {
  it('retira da fila o pedido com mais de 2 dias desde o último acionamento', () => {
    expect(migrationSql).toContain("p_max_age interval default interval '2 days'");
    expect(migrationSql).toMatch(/r\.id = j\.current_run_id\),\s*j\.created_at/);
    expect(migrationSql).toContain("j.status in ('queued', 'retryable', 'processing')");
    expect(migrationSql).toContain("last_error_code = 'fila_expirada'");
  });

  it('não interrompe um job que está sendo lido agora', () => {
    expect(migrationSql).toContain('j.lease_expires_at is null or j.lease_expires_at < now()');
  });

  it('marca o processo como falha, sem deixá-lo em fila', () => {
    expect(migrationSql).toContain("set status = 'extraction_failed'");
  });

  it('roda de hora em hora pelo pg_cron', () => {
    expect(migrationSql).toContain("cron.schedule('process-pdf-expire-stale-queue', '7 * * * *'");
  });

  it('não fica exposta para usuários do app', () => {
    expect(migrationSql).toMatch(/revoke all on function public\.expire_stale_process_extraction_jobs\(interval\) from public, anon, authenticated/);
  });
});
