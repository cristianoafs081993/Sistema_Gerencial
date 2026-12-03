// Executa a migration de sugestões de melhoria em PGlite, com stubs mínimos de auth/storage do Supabase.
// Uso: SIAFI_SQL_RUNTIME=<pasta com @electric-sql/pglite instalado> node scripts/test-sugestoes-melhoria-db.mjs
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(resolve(process.env.SIAFI_SQL_RUNTIME || '.codex-temp/rd-sql', 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const ADMIN = '99999999-9999-4999-8999-999999999999';

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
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
  insert into public.user_campus_preferences values ('${USER_B}', '158155');
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  grant usage on schema storage to authenticated;
  grant select, insert, delete on storage.objects to authenticated;
  grant usage on sequence storage.objects_id_seq to authenticated;
  alter table storage.objects enable row level security;
`);

const migration = await readFile(new URL('../supabase/migrations/20261203120000_sugestoes_melhoria.sql', import.meta.url), 'utf8');
await db.exec(migration);
await db.exec(migration); // idempotente

async function as(uid, email, role = '') {
  await db.exec(`reset role; select set_config('test.uid', '${uid}', false), set_config('test.email', '${email}', false),
    set_config('test.role', '${role}', false); set role authenticated;`);
}

const insert = (row) =>
  db.query(
    `insert into public.sugestoes_melhoria (user_id, tipo, descricao, pagina_path, captura_path, status, resposta)
     values ($1, $2, $3, $4, $5, $6, $7) returning *`,
    [row.user_id, row.tipo, row.descricao, row.pagina_path ?? null, row.captura_path ?? null, row.status ?? null, row.resposta ?? null],
  );

// Usuário A envia; o banco ignora status/resposta forjados e preenche autor e campus.
await as(USER_A, 'a@ifrn.edu.br');
let r = await insert({ user_id: USER_B, tipo: 'ideia', descricao: '  Filtro por favorecido  ', pagina_path: '/empenhos', status: 'feita', resposta: 'x' });
const sA = r.rows[0];
assert.equal(sA.user_id, USER_A);
assert.equal(sA.user_email, 'a@ifrn.edu.br');
assert.equal(sA.campus_uasg, '158366');
assert.equal(sA.status, 'recebida');
assert.equal(sA.resposta, null);
assert.equal(sA.descricao, 'Filtro por favorecido');

await assert.rejects(insert({ user_id: USER_A, tipo: 'outro', descricao: 'Tipo inválido' }));
await assert.rejects(insert({ user_id: USER_A, tipo: 'ideia', descricao: 'oi' }));
await assert.rejects(insert({ user_id: USER_A, tipo: 'ideia', descricao: 'Captura alheia', captura_path: `${USER_B}/x.png` }), /Captura de tela inválida/);

// Upload na própria pasta: ok; na pasta de outro: recusado.
await db.query(`insert into storage.objects (bucket_id, name) values ('sugestoes-capturas', $1)`, [`${USER_A}/a.png`]);
await assert.rejects(db.query(`insert into storage.objects (bucket_id, name) values ('sugestoes-capturas', $1)`, [`${USER_B}/b.png`]));

// Usuário B envia e não vê a de A; não consegue mudar status.
await as(USER_B, 'b@ifrn.edu.br');
r = await insert({ user_id: USER_B, tipo: 'problema', descricao: 'Tela de contratos travou' });
assert.equal(r.rows[0].campus_uasg, '158155');
r = await db.query('select id from public.sugestoes_melhoria');
assert.equal(r.rows.length, 1);
r = await db.query(`update public.sugestoes_melhoria set status = 'feita' returning id`);
assert.equal(r.rows.length, 0);
r = await db.query(`select name from storage.objects`);
assert.equal(r.rows.length, 0);

// Anônimo não lê nada.
await db.exec(`reset role; set role anon;`);
await assert.rejects(db.query('select * from public.sugestoes_melhoria'));

// Superadmin vê todas, muda status e responde; descrição do autor não muda.
await as(ADMIN, 'admin@ifrn.edu.br', 'superadmin');
r = await db.query('select id from public.sugestoes_melhoria');
assert.equal(r.rows.length, 2);
r = await db.query(
  `update public.sugestoes_melhoria set status = 'em_analise', resposta = '  Vamos ver  ', descricao = 'alterada' where id = $1 returning *`,
  [sA.id],
);
assert.equal(r.rows[0].status, 'em_analise');
assert.equal(r.rows[0].resposta, 'Vamos ver');
assert.equal(r.rows[0].descricao, 'Filtro por favorecido');
assert.ok(r.rows[0].status_updated_at);
r = await db.query(`select name from storage.objects`);
assert.equal(r.rows.length, 1);

// Autor vê o novo status e a resposta.
await as(USER_A, 'a@ifrn.edu.br');
r = await db.query('select status, resposta from public.sugestoes_melhoria');
assert.deepEqual(r.rows, [{ status: 'em_analise', resposta: 'Vamos ver' }]);

console.log('OK: migration de sugestões de melhoria validada em PGlite.');
