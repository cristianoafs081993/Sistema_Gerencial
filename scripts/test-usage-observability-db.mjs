// Executa a migration de observabilidade de uso em PGlite, com stubs mínimos de auth/Supabase.
// Uso: SIAFI_SQL_RUNTIME=<pasta com @electric-sql/pglite instalado> node scripts/test-usage-observability-db.mjs
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(resolve(process.env.SIAFI_SQL_RUNTIME || '.codex-temp/rd-sql', 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), deleted_at timestamptz);
  create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create or replace function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object('email', nullif(current_setting('test.email', true), ''),
                              'app_metadata', jsonb_build_object('role', nullif(current_setting('test.role', true), '')))
  $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on all functions in schema auth to authenticated, anon;
  create or replace function public.is_superadmin_jwt() returns boolean language sql stable as $$
    select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'superadmin'
  $$;
  create table public.user_campus_preferences (user_id uuid primary key, campus_uasg text not null);
  create or replace function public.current_user_campus_uasg() returns text language sql stable security definer as $$
    select coalesce((select campus_uasg from public.user_campus_preferences where user_id = auth.uid()), '158366')
  $$;
  create or replace function public.current_user_org_id() returns uuid language sql stable as $$ select null::uuid $$;
  create table public.audit_log (id serial primary key, user_id uuid, user_email text not null, event_type text not null,
    ip_address text, created_at timestamptz not null default now());
  create table public.automation_savings_events (id serial primary key, user_email text, occurred_at timestamptz default now(),
    saved_minutes numeric not null);
  insert into auth.users (id, email) values ('${USER_A}', 'a@ifrn.edu.br'), ('${USER_B}', 'b@ifrn.edu.br');
  insert into public.user_campus_preferences values ('${USER_B}', '158155');
  insert into public.automation_savings_events (user_email, saved_minutes) values ('a@ifrn.edu.br', 12.5);
`);

const migration = await readFile(
  new URL('../supabase/migrations/20261130120000_usage_observability.sql', import.meta.url),
  'utf8',
);
await db.exec(migration);

async function as(uid, email, role = '') {
  await db.exec(`reset role; select set_config('test.uid', '${uid}', false), set_config('test.email', '${email}', false),
    set_config('test.role', '${role}', false); set role authenticated;`);
}

const batch = (payload) => db.query('select public.record_usage_batch($1::jsonb) as r', [JSON.stringify(payload)]);

// Sem login: recusa.
await as('', '');
await assert.rejects(batch({}), /Sessão expirada/);

// Usuário A: abre sessão, visita duas telas, usa função e extensão.
await as(USER_A, 'a@ifrn.edu.br');
await batch({ session_id: SESSION, client: { device_type: 'desktop', browser: 'Chrome', os: 'Windows' }, screens: [{ screen_id: 'dashboard', visits: 1, active_seconds: 0 }] });
let r = await batch({
  session_id: SESSION,
  screens: [
    { screen_id: 'dashboard', visits: 0, active_seconds: 45 },
    { screen_id: 'empenhos', visits: 2, active_seconds: 9999 },
    { screen_id: 'Tela Inválida', visits: 1, active_seconds: 10 },
  ],
  features: [
    { source: 'web', kind: 'edge_function', name: 'gerar-etp-comprasnet', uses: 2, failures: 1, total_duration_ms: 3000, max_duration_ms: 2000 },
    { source: 'extension', kind: 'palette_command', name: 'encdg', context: 'suap', uses: 3, last_used_at: new Date().toISOString() },
    { source: 'extension', kind: 'desconhecido', name: 'x', uses: 1 },
    { source: 'web', kind: 'export', name: "x'; drop table x;--", uses: 1 },
  ],
  errors: [{ kind: 'js_error', message: 'TypeError: x is undefined', screen_id: 'empenhos', detail: { file: 'index.js' } }],
});
assert.deepEqual(r.rows[0].r, { screens: 2, features: 2, errors: 1 });

// Usuário A não lê as tabelas (só superadmin), e nem relatório.
assert.equal((await db.query('select count(*)::int as n from public.usage_sessions')).rows[0].n, 0);
await assert.rejects(db.query("select public.get_usage_report('2020-01-01', '2100-01-01')"), /permission denied|superadmin/);
await assert.rejects(db.query("insert into public.usage_sessions (id, user_id) values (gen_random_uuid(), '" + USER_A + "')"), /permission denied/);

// Usuário B não sequestra a sessão de A.
await as(USER_B, 'b@ifrn.edu.br');
await batch({ session_id: SESSION, end_reason: 'logout', screens: [{ screen_id: 'contratos', visits: 1, active_seconds: 30 }] });

// Teto de erros por hora.
const manyErrors = Array.from({ length: 20 }, (_, i) => ({ kind: 'request_failure', message: `falha ${i}` }));
for (let i = 0; i < 4; i += 1) await batch({ errors: manyErrors });

await db.exec('reset role');
const session = (await db.query(`select * from public.usage_sessions where id = '${SESSION}'`)).rows[0];
assert.equal(session.user_id, USER_A);
assert.equal(session.end_reason, null, 'B não pode encerrar a sessão de A');
assert.equal(session.heartbeat_count, 2);
assert.ok(session.active_seconds <= 120, `tempo ativo limitado ao relógio: ${session.active_seconds}`);
assert.equal(session.campus_uasg, '158366');
const empenhos = (await db.query(`select * from public.usage_screen_daily where screen_id = 'empenhos'`)).rows[0];
assert.equal(empenhos.visits, 2);
assert.equal(empenhos.active_seconds, 300, 'segundos por tela limitados a 300 por lote');
assert.equal((await db.query(`select count(*)::int as n from public.usage_error_events where user_id = '${USER_B}'`)).rows[0].n, 60);
const contratos = (await db.query(`select campus_uasg from public.usage_screen_daily where screen_id = 'contratos'`)).rows[0];
assert.equal(contratos.campus_uasg, '158155', 'campus vem do servidor');

// IP preenchido pelo cabeçalho da requisição.
await db.exec(`select set_config('request.headers', '{"x-forwarded-for": "200.137.1.2, 10.0.0.1"}', false);
  insert into public.audit_log (user_id, user_email, event_type) values ('${USER_A}', 'a@ifrn.edu.br', 'login');`);
assert.equal((await db.query('select ip_address from public.audit_log')).rows[0].ip_address, '200.137.1.2');

// Relatório do superadmin.
await as(USER_A, 'admin@ifrn.edu.br', 'superadmin');
const today = (await db.query("select (now() at time zone 'America/Fortaleza')::date::text as d")).rows[0].d;
const report = (await db.query('select public.get_usage_report($1::date, $1::date) as r', [today])).rows[0].r;
assert.equal(report.summary.registered_users, 2);
assert.equal(report.summary.active_users, 2);
assert.equal(report.summary.sessions, 1);
assert.equal(report.summary.logins, 1);
assert.equal(Number(report.summary.saved_minutes), 12.5);
assert.equal(report.summary.extension_uses, 3);
assert.ok(report.by_screen.some((s) => s.screen_id === 'empenhos' && s.visits === 2));
assert.ok(report.by_feature.some((f) => f.name === 'gerar-etp-comprasnet' && f.failures === 1 && Number(f.avg_duration_ms) === 1500));
assert.ok(report.by_campus.some((c) => c.campus_uasg === '158155' && c.active_users === 1));
assert.ok(report.by_user.some((u) => u.email === 'a@ifrn.edu.br' && Number(u.saved_minutes) === 12.5));
await assert.rejects(db.query("select public.get_usage_report('2026-02-01', '2026-01-01')"), /Período inválido/);

// Manutenção: fecha sessão inativa.
await db.exec(`reset role; update public.usage_sessions set last_seen_at = now() - interval '2 hours';`);
const maint = (await db.query('select public.maintain_usage_observability() as r')).rows[0].r;
assert.equal(maint.closed_sessions, 1);
assert.equal((await db.query('select end_reason from public.usage_sessions')).rows[0].end_reason, 'inactivity');

await db.close();
console.log('Observabilidade de uso: gravação, limites, isolamento, IP, relatório e manutenção validados.');
