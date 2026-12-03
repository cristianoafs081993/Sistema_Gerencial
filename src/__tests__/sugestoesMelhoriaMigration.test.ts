// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Execução real em PGlite: scripts/test-sugestoes-melhoria-db.mjs.
const migrationSql = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261203120000_sugestoes_melhoria.sql'),
  'utf8',
);

describe('migration de sugestoes de melhoria', () => {
  it('habilita RLS: autor envia e le as proprias; superadmin trata', () => {
    expect(migrationSql).toContain('alter table public.sugestoes_melhoria enable row level security;');
    expect(migrationSql).toContain('for insert to authenticated with check (user_id = auth.uid());');
    expect(migrationSql).toContain('for select to authenticated using (user_id = auth.uid() or public.is_superadmin_jwt());');
    expect(migrationSql).toContain('for update to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());');
    expect(migrationSql).toContain('revoke all on public.sugestoes_melhoria from anon, authenticated;');
  });

  it('preenche autor, campus e status no banco', () => {
    expect(migrationSql).toContain('new.user_id := auth.uid();');
    expect(migrationSql).toContain('new.campus_uasg := public.current_user_campus_uasg();');
    expect(migrationSql).toContain("new.status := 'recebida';");
    expect(migrationSql).toContain("check (status in ('recebida', 'em_analise', 'feita'))");
  });

  it('guarda capturas em bucket privado, na pasta do usuario', () => {
    expect(migrationSql).toContain("values ('sugestoes-capturas', 'sugestoes-capturas', false, 5242880");
    expect(migrationSql).toContain('(storage.foldername(name))[1] = auth.uid()::text');
  });
});
