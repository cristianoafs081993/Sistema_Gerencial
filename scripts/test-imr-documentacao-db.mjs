import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(resolve(process.env.SIAFI_SQL_RUNTIME || '.codex-temp/rd-sql', 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

const ORG_A = '10000000-0000-4000-8000-000000000001';
const ORG_B = '10000000-0000-4000-8000-000000000002';
const USER_FISCAL_A = '20000000-0000-4000-8000-000000000001';
const USER_SEM_PERM_A = '20000000-0000-4000-8000-000000000002';
const USER_FISCAL_A_OUTRO_CAMPUS = '20000000-0000-4000-8000-000000000003';
const USER_FISCAL_B = '20000000-0000-4000-8000-000000000004';
const GROUP_FISCAIS = '30000000-0000-4000-8000-000000000001';

await db.exec(`
  create schema auth;
  create schema storage;
  create role anon;
  create role authenticated;
  create role service_role bypassrls;

  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object(
      'email', nullif(current_setting('test.email', true), ''),
      'app_metadata', jsonb_build_object('role', nullif(current_setting('test.role', true), ''))
    )
  $$;

  create table storage.buckets (
    id text primary key,
    name text,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  create function storage.filename(name text) returns text language sql as $$
    select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
  $$;

  grant usage on schema auth, storage to authenticated, service_role;
  grant select, insert, update, delete on storage.objects to authenticated;

  create table public.orgs (id uuid primary key, slug text not null, name text not null);
  create table public.org_users (org_id uuid not null, user_id uuid primary key, role text not null default 'member');
  create table public.user_campus_preferences (user_id uuid primary key, campus_uasg text not null);
  create table public.screen_groups (id text primary key, name text not null);
  create table public.app_screens (
    id text primary key,
    screen_group_id text not null,
    name text not null,
    path text not null,
    sort_order integer not null default 0,
    is_admin_only boolean not null default false,
    is_active boolean not null default true
  );
  create table public.org_module_permissions (
    org_id uuid not null,
    screen_id text not null,
    can_access boolean not null default true,
    primary key (org_id, screen_id)
  );
  create table public.user_groups (id uuid primary key, slug text not null unique, name text not null);
  create table public.user_group_memberships (user_id uuid not null, email text not null, group_id uuid not null, primary key (user_id, group_id));
  create table public.user_group_screen_permissions (
    group_id uuid not null,
    screen_id text not null,
    can_access boolean not null default true,
    updated_at timestamptz default now(),
    primary key (group_id, screen_id)
  );
  create table public.contratos_api (id uuid primary key);

  create function public.is_superadmin_jwt() returns boolean language sql stable as $$
    select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'superadmin'
  $$;
  create function public.default_org_id() returns uuid language sql stable security definer as $$
    select '${ORG_A}'::uuid
  $$;
  create function public.current_user_org_id() returns uuid language sql stable security definer as $$
    select coalesce((select org_id from public.org_users where user_id = auth.uid()), public.default_org_id())
  $$;
  create function public.current_user_campus_uasg() returns text language sql stable security definer as $$
    select coalesce((select campus_uasg from public.user_campus_preferences where user_id = auth.uid()), '158366')
  $$;

  insert into auth.users (id, email) values
    ('${USER_FISCAL_A}', 'fiscal-a@ifrn.edu.br'),
    ('${USER_SEM_PERM_A}', 'leitor@ifrn.edu.br'),
    ('${USER_FISCAL_A_OUTRO_CAMPUS}', 'fiscal-natal@ifrn.edu.br'),
    ('${USER_FISCAL_B}', 'fiscal-b@ufersa.edu.br');
  insert into public.orgs values ('${ORG_A}', 'ifrn-cn', 'IFRN CN'), ('${ORG_B}', 'ufersa', 'UFERSA');
  insert into public.org_users (org_id, user_id) values
    ('${ORG_A}', '${USER_FISCAL_A}'),
    ('${ORG_A}', '${USER_SEM_PERM_A}'),
    ('${ORG_A}', '${USER_FISCAL_A_OUTRO_CAMPUS}'),
    ('${ORG_B}', '${USER_FISCAL_B}');
  insert into public.user_campus_preferences values
    ('${USER_FISCAL_A}', '158366'),
    ('${USER_SEM_PERM_A}', '158366'),
    ('${USER_FISCAL_A_OUTRO_CAMPUS}', '158155'),
    ('${USER_FISCAL_B}', '158366');
  insert into public.screen_groups values ('contratos', 'Contratos');
  insert into public.user_groups values ('${GROUP_FISCAIS}', 'fiscais-de-contratos', 'Fiscais de Contratos');
  insert into public.user_group_memberships values
    ('${USER_FISCAL_A}', 'fiscal-a@ifrn.edu.br', '${GROUP_FISCAIS}'),
    ('${USER_FISCAL_A_OUTRO_CAMPUS}', 'fiscal-natal@ifrn.edu.br', '${GROUP_FISCAIS}'),
    ('${USER_FISCAL_B}', 'fiscal-b@ufersa.edu.br', '${GROUP_FISCAIS}');
`);

const migration = await readFile(
  new URL('../supabase/migrations/20261204120000_create_imr_documentacao.sql', import.meta.url),
  'utf8',
);
await db.exec(migration);
const migrationModelos = await readFile(
  new URL('../supabase/migrations/20261209193000_create_imr_checklist_modelos.sql', import.meta.url),
  'utf8',
);
await db.exec(migrationModelos);

async function asUser(uid, email = '', role = '') {
  await db.exec(`
    reset role;
    select set_config('test.uid', '${uid}', false),
           set_config('test.email', '${email}', false),
           set_config('test.role', '${role}', false);
    set role authenticated;
  `);
}

// 1. Bucket e registro da tela
const bucket = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'imr-fornecedor-docs'")).rows[0];
assert.equal(bucket.public, false);
assert.equal(Number(bucket.file_size_limit), 41943040);
assert.ok(bucket.allowed_mime_types.includes('application/pdf'));
assert.ok(bucket.allowed_mime_types.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));

const screen = (await db.query("select id, screen_group_id, path from public.app_screens where id = 'imr-documentacao'")).rows[0];
assert.deepEqual(screen, { id: 'imr-documentacao', screen_group_id: 'contratos', path: '/imr-documentacao' });
const groupPerm = (await db.query("select can_access from public.user_group_screen_permissions where group_id = $1 and screen_id = 'imr-documentacao'", [GROUP_FISCAIS])).rows[0];
assert.equal(groupPerm.can_access, true);

// 2. Fiscal A cria contrato, checklist, competência, documento, evento e lote
await asUser(USER_FISCAL_A, 'fiscal-a@ifrn.edu.br');
const contrato = (await db.query(
  `insert into public.imr_contratos (contrato_numero, fornecedor_nome, fornecedor_cnpj, preposto_email)
   values ('05/2026', 'Empresa Limpeza LTDA', '12345678000190', 'preposto@empresa.com') returning *`,
)).rows[0];
assert.equal(contrato.org_id, ORG_A);
assert.equal(contrato.campus_uasg, '158366');

const item = (await db.query(
  `insert into public.imr_contrato_itens_padrao (imr_contrato_id, sort_order, titulo, formatos_aceitos)
   values ($1, 1, 'Folha de Pagamento', 'pdf') returning *`,
  [contrato.id],
)).rows[0];

const comp = (await db.query(
  `insert into public.imr_competencias (imr_contrato_id, ano, mes, access_token_hash)
   values ($1, 2026, 12, repeat('a', 64)) returning *`,
  [contrato.id],
)).rows[0];

const doc = (await db.query(
  `insert into public.imr_competencia_documentos (competencia_id, item_padrao_id, sort_order, titulo, suap_assunto)
   values ($1, $2, 1, 'Folha de Pagamento', 'Folha de Pagamento - 12/2026') returning *`,
  [comp.id, item.id],
)).rows[0];

const evt = (await db.query(
  `insert into public.imr_documento_eventos (competencia_id, documento_id, event_type, actor_type, actor_email)
   values ($1, $2, 'link_gerado', 'fiscal', 'fiscal-a@ifrn.edu.br') returning *`,
  [comp.id, doc.id],
)).rows[0];
assert.equal(evt.event_type, 'link_gerado');
await assert.rejects(db.query("update public.imr_documento_eventos set event_type = 'link_revogado' where id = $1", [evt.id]), /permission denied/);
await assert.rejects(db.query('delete from public.imr_documento_eventos where id = $1', [evt.id]), /permission denied/);

// Storage: Fiscal A acessa org A, mas não org B
const pathOrgA = `${ORG_A}/${contrato.id}/${comp.id}/${doc.id}/v1.pdf`;
await db.query("insert into storage.objects (bucket_id, name) values ('imr-fornecedor-docs', $1)", [pathOrgA]);
await assert.rejects(
  db.query("insert into storage.objects (bucket_id, name) values ('imr-fornecedor-docs', $1)", [`${ORG_B}/${contrato.id}/${comp.id}/${doc.id}/v1.pdf`]),
  /row-level security/,
);

// Lote SUAP: claim condicional único e timestamp pelo servidor
const batch = (await db.query(
  `insert into public.imr_suap_upload_batches (competencia_id, suap_processo_id, suap_processo_key, document_ids, updated_at)
   values ($1, '498930', '23035002988202697', ARRAY[$2::uuid], '2000-01-01') returning *`,
  [comp.id, doc.id],
)).rows[0];
assert.ok(batch.updated_at.getUTCFullYear() > 2000, 'trigger carimba updated_at');
assert.equal((await db.query('update public.imr_suap_upload_batches set opened_at = now() where id = $1 and opened_at is null returning id', [batch.id])).rows.length, 1);
assert.equal((await db.query('update public.imr_suap_upload_batches set opened_at = now() where id = $1 and opened_at is null returning id', [batch.id])).rows.length, 0);

// Modelos de checklist: um padrão por campus, itens em cascata
const modelo = (await db.query("insert into public.imr_checklist_modelos (nome, padrao) values ('Limpeza', true) returning *")).rows[0];
assert.equal(modelo.org_id, ORG_A);
assert.equal(modelo.campus_uasg, '158366');
await db.query("insert into public.imr_checklist_modelo_itens (modelo_id, sort_order, titulo) values ($1, 1, 'Folha de Pagamento')", [modelo.id]);
await assert.rejects(db.query("insert into public.imr_checklist_modelos (nome, padrao) values ('Outro', true)"), /duplicate key/);
const modelo2 = (await db.query("insert into public.imr_checklist_modelos (nome) values ('Vigilância') returning *")).rows[0];
assert.equal(modelo2.padrao, false);

// 3. Usuário autenticado sem grupo fiscal/tela não lê nem escreve
await asUser(USER_SEM_PERM_A, 'leitor@ifrn.edu.br');
assert.equal((await db.query('select * from public.imr_contratos')).rows.length, 0);
assert.equal((await db.query('select * from public.imr_checklist_modelos')).rows.length, 0, 'sem permissão não lê modelos');
assert.equal((await db.query("select * from storage.objects where bucket_id = 'imr-fornecedor-docs'")).rows.length, 0);
await assert.rejects(db.query("insert into public.imr_contratos (contrato_numero, fornecedor_nome) values ('99/2026', 'X')"), /row-level security/);

// 4. Isolamento por campus e por órgão
await asUser(USER_FISCAL_A_OUTRO_CAMPUS, 'fiscal-natal@ifrn.edu.br');
assert.equal((await db.query('select * from public.imr_contratos')).rows.length, 0, 'outro campus não lê');
assert.equal((await db.query('select * from public.imr_checklist_modelos')).rows.length, 0, 'outro campus não lê modelos');
assert.equal((await db.query('select * from public.imr_checklist_modelo_itens')).rows.length, 0, 'outro campus não lê itens de modelo');
await assert.rejects(
  db.query('insert into public.imr_checklist_modelo_itens (modelo_id, titulo) values ($1, $2)', [modelo.id, 'Intruso']),
  /row-level security/,
);
assert.equal((await db.query('select * from public.imr_competencias')).rows.length, 0);

await asUser(USER_FISCAL_B, 'fiscal-b@ufersa.edu.br');
assert.equal((await db.query('select * from public.imr_contratos')).rows.length, 0, 'outro órgão não lê');
assert.equal((await db.query("select * from storage.objects where bucket_id = 'imr-fornecedor-docs'")).rows.length, 0, 'outro órgão não lê storage');

// 5. Anon bloqueado
await db.exec('reset role; set role anon;');
await assert.rejects(db.query('select * from public.imr_contratos'), /permission denied/);
await assert.rejects(db.query('select * from public.imr_competencias'), /permission denied/);
await assert.rejects(db.query('select * from public.imr_competencia_documentos'), /permission denied/);
await assert.rejects(db.query('select * from public.imr_suap_upload_batches'), /permission denied/);
await assert.rejects(db.query('select * from public.imr_checklist_modelos'), /permission denied/);
await assert.rejects(db.query('select * from public.imr_checklist_modelo_itens'), /permission denied/);

await db.close();
console.log('IMR Documentacao DB test: bucket privado, modelos de checklist (um padrão por campus), RLS org/campus/grupo, append-only eventos, claim único do lote e app_screens aprovados.');
