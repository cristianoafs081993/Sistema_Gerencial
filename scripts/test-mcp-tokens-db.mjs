// Valida a migration dos tokens MCP em PGlite: criação só por superadmin, hash SHA-256 igual ao da
// Edge Function, hash invisível para o navegador, revogação e cache de sessão restrito ao service role.
// Uso: SIAFI_SQL_RUNTIME=<pasta com @electric-sql/pglite instalado> node scripts/test-mcp-tokens-db.mjs
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(resolve(process.env.SIAFI_SQL_RUNTIME || '.codex-temp/rd-sql', 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

const SUPER = '00000000-0000-0000-0000-000000000001';
const OTHER = '00000000-0000-0000-0000-000000000002';

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  insert into auth.users values ('${SUPER}', 'super@example.com'), ('${OTHER}', 'outro@example.com');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function public.is_superadmin_jwt() returns boolean language sql stable as $$ select coalesce(current_setting('test.super', true), '') = 'true' $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261205200000_mcp_access_tokens.sql', import.meta.url), 'utf8'));

async function as(uid, isSuper) {
  await db.exec(`reset role; select set_config('test.uid', '${uid}', false), set_config('test.super', '${isSuper}', false); set role authenticated;`);
}

// Usuário comum não cria token.
await as(OTHER, false);
await assert.rejects(db.query(`select * from create_mcp_token('meu', 30)`), /superadministrador/);

// Superadmin cria; hash gravado bate com o SHA-256 usado pela Edge Function.
await as(SUPER, true);
const created = (await db.query(`select * from create_mcp_token('Claude Code', 30)`)).rows[0];
assert.match(created.token, /^siages_mcp_[0-9a-f]{64}$/);
assert.equal(created.token_prefix, created.token.slice(0, 19));
await assert.rejects(db.query(`select * from create_mcp_token('x', 400)`), /Validade/);

// Navegador vê os próprios tokens, mas nunca o hash.
const listed = (await db.query('select id, name, token_prefix from mcp_access_tokens')).rows;
assert.equal(listed.length, 1);
await assert.rejects(db.query('select token_hash from mcp_access_tokens'), /permission denied/);
await assert.rejects(db.query('select * from mcp_session_cache'), /permission denied/);
await assert.rejects(db.query(`insert into mcp_audit_log (method, ok) values ('x', true)`), /permission denied/);

// Outro usuário não vê nem revoga o token do superadmin.
await as(OTHER, false);
assert.equal((await db.query('select id from mcp_access_tokens')).rows.length, 0);
await assert.rejects(db.query(`select revoke_mcp_token('${created.id}')`), /não encontrado/);

await db.exec('reset role');
const stored = (await db.query(`select token_hash from mcp_access_tokens where id = '${created.id}'`)).rows[0];
assert.equal(stored.token_hash, createHash('sha256').update(created.token, 'utf8').digest('hex'));
await db.exec(`insert into mcp_session_cache (token_id, access_token, expires_at) values ('${created.id}', 'jwt', now() + interval '1 hour')`);

// Dono revoga: token marcado e cache de sessão apagado.
await as(SUPER, true);
await db.query(`select revoke_mcp_token('${created.id}')`);
await db.exec('reset role');
assert.ok((await db.query(`select revoked_at from mcp_access_tokens where id = '${created.id}'`)).rows[0].revoked_at);
assert.equal((await db.query('select count(*)::int as n from mcp_session_cache')).rows[0].n, 0);

await db.close();
console.log('Tokens MCP: criação restrita, hash compatível, hash oculto, revogação e cache protegido validados.');
