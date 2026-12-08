// Barra politicas de RLS que chamam auth.uid(), auth.jwt(), auth.role(), auth.email() ou
// current_setting() sem envolver em (select ...). Sem o select, o Postgres recalcula a funcao
// em cada linha lida e o Supabase acusa o aviso de desempenho auth_rls_initplan.
//
// Certo:   using (user_id = (select auth.uid()))
// Errado:  using (user_id = auth.uid())
//
// Uso: node scripts/check-rls-initplan.mjs [pasta-de-migrations]
// Roda tambem dentro do `npm test` (src/__tests__/rlsInitplanGuard.test.ts), portanto no CI.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Migrations ate esta versao sao anteriores a regra. As politicas delas ja foram corrigidas no
// banco por migrations aplicadas direto no Supabase (rls_wrap_auth_calls_batch1..4 em 3/12/2026,
// rls_initplan_fix_2026_12_07 e 20261208214032_rls_initplan_user_notification_reads), entao o
// texto antigo continua no repositorio so como historico. Toda migration nova e conferida.
export const BASELINE_VERSION = '20261208191927';

const AUTH_CALL = /\b(auth\s*\.\s*(?:uid|jwt|role|email)\s*\(\s*\)|current_setting\s*\()/gi;
const POLICY_START = /\b(create|alter)\s+policy\b/gi;

// Troca comentarios por espacos, mantendo as quebras de linha para o numero da linha continuar certo.
function blankComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/--[^\n]*/g, (line) => ' '.repeat(line.length));
}

// A chamada esta protegida quando o que vem antes dela, ignorando espacos e parenteses, e `select`.
function isWrapped(text, index) {
  let cursor = index - 1;
  while (cursor >= 0 && /[\s(]/.test(text[cursor])) cursor -= 1;
  return /select$/i.test(text.slice(Math.max(0, cursor - 5), cursor + 1));
}

function lineAt(text, index) {
  return text.slice(0, index).split('\n').length;
}

export function findUnwrappedAuthCalls(sql) {
  const text = blankComments(sql);
  const problems = [];
  for (const start of text.matchAll(POLICY_START)) {
    const end = text.indexOf(';', start.index);
    const statement = text.slice(start.index, end === -1 ? text.length : end);
    const name = statement.match(/policy\s+("(?:[^"]|"")+"|[\w.]+)/i)?.[1] ?? '?';
    for (const call of statement.matchAll(AUTH_CALL)) {
      if (isWrapped(statement, call.index)) continue;
      problems.push({
        policy: name,
        call: call[1].replace(/\s+/g, ''),
        line: lineAt(text, start.index + call.index),
      });
    }
  }
  return problems;
}

export function migrationVersion(fileName) {
  return fileName.match(/^(\d+)_/)?.[1] ?? null;
}

export function checkMigrationsDir(dir, baseline = BASELINE_VERSION) {
  const results = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    const version = migrationVersion(file);
    if (!version || version <= baseline) continue;
    for (const problem of findUnwrappedAuthCalls(readFileSync(join(dir, file), 'utf8'))) {
      results.push({ file, ...problem });
    }
  }
  return results;
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const dir = resolve(process.argv[2] ?? 'supabase/migrations');
  const problems = checkMigrationsDir(dir);
  if (problems.length > 0) {
    console.error('Politica de RLS chamando auth()/current_setting() sem (select ...):');
    for (const p of problems) {
      console.error(`  ${p.file}:${p.line} politica ${p.policy}: ${p.call} precisa ficar dentro de (select ...)`);
    }
    console.error('Regra em AGENTS.md e docs/database/SCHEMA_OVERVIEW.md (secao "RLS: auth() sempre dentro de select").');
    process.exit(1);
  }
  console.log('RLS: nenhuma politica nova chama auth() sem (select ...).');
}
