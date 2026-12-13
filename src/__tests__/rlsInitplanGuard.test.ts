// @vitest-environment node
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  BASELINE_VERSION,
  checkMigrationsDir,
  findUnwrappedAuthCalls,
} from '../../scripts/check-rls-initplan.mjs';

// Regra: politica de RLS chama auth.*() e current_setting() so dentro de (select ...),
// senao o Postgres recalcula em cada linha (aviso auth_rls_initplan do Supabase).
describe('guarda de RLS contra auth() calculado por linha', () => {
  it('reprova auth.uid(), auth.jwt(), auth.role(), auth.email() e current_setting() soltos', () => {
    const sql = `
      create policy "le" on public.t for select to authenticated using (user_id = auth.uid());
      create policy p2 on public.t for insert with check ((auth.jwt() ->> 'email') = email);
      alter policy p3 on public.t using (auth.role() = 'authenticated' and auth.email() is not null);
      create policy p4 on public.t using (org = current_setting('request.org', true));
      create policy p5 on public.t using (exists (select 1 from m where m.user_id = auth.uid()));
    `;
    expect(findUnwrappedAuthCalls(sql).map((p) => `${p.policy}:${p.call}`)).toEqual([
      '"le":auth.uid()',
      'p2:auth.jwt()',
      'p3:auth.role()',
      'p3:auth.email()',
      'p4:current_setting(',
      'p5:auth.uid()',
    ]);
  });

  it('aceita as formas com select, inclusive como o Postgres reescreve', () => {
    const sql = `
      create policy a on public.t using (user_id = (select auth.uid()));
      create policy b on public.t using (user_id = ( SELECT auth.uid() AS uid));
      create policy c on public.t using (((select auth.jwt()) ->> 'email') = email);
      create policy d on public.t using ((select (auth.jwt() ->> 'role')) = 'x');
      create policy e on public.t using (org = (select current_setting('request.org', true)));
      execute format('create policy f on %I using (user_id = (select auth.uid()))', tabela);
    `;
    expect(findUnwrappedAuthCalls(sql)).toEqual([]);
  });

  it('ignora comentarios, coluna com default auth.uid() e funcoes fora de politica', () => {
    const sql = `
      -- create policy velha on t using (user_id = auth.uid());
      /* alter policy x on t using (auth.uid() = user_id); */
      create table t (user_id uuid default auth.uid());
      create function f() returns uuid language sql as $$ select auth.uid() $$;
      create policy ok on t using (user_id = (select auth.uid()));
    `;
    expect(findUnwrappedAuthCalls(sql)).toEqual([]);
  });

  it('aponta a linha da chamada solta', () => {
    const sql = 'drop policy if exists x on t;\ncreate policy x on t\n  using (\n    user_id = auth.uid()\n  );';
    expect(findUnwrappedAuthCalls(sql)).toEqual([{ policy: 'x', call: 'auth.uid()', line: 4 }]);
  });

  it(`nenhuma migration depois de ${BASELINE_VERSION} cria politica com auth() solto`, () => {
    const problems = checkMigrationsDir(join(process.cwd(), 'supabase/migrations'));
    expect(problems.map((p) => `${p.file}:${p.line} ${p.policy} ${p.call}`)).toEqual([]);
  });

  it('a base deixaria passar a migration de 08/12 que causou o aviso, e a correcao fica conferida', () => {
    const dir = join(process.cwd(), 'supabase/migrations');
    const semBase = checkMigrationsDir(dir, '20261208000000').map((p) => p.file);
    expect(semBase).toContain('20261208130000_create_user_notification_reads.sql');
    expect(semBase).not.toContain('20261208214032_rls_initplan_user_notification_reads.sql');
  });
});
