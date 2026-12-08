// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const migrationSql = read('supabase/migrations/20261207230000_ai_user_gemini_keys.sql');

const AI_FUNCTIONS = [
  'analisar-documento-licitacao',
  'analisar-liquidacao-siafi',
  'analisar-liquidacao-siafi-worker',
  'assistente-gerencial',
  'consultor',
  'extrair-bolsistas-documento',
  'gerar-contrato-licitacao',
  'gerar-etp-comprasnet',
  'gerar-etp-servicos-continuos',
  'gerar-mapa-riscos-licitacao',
  'gerar-termo-referencia-compras',
  'gerar-texto-etp-secao',
  'pesquisar-precos',
  'process-pdf',
  'process-pdf-worker',
  'sugerir-respostas-etp-servicos-continuos',
  'sugerir-respostas-termo-referencia',
];

describe('chave própria do Gemini por usuário', () => {
  it('começa desligada e mantém Currais Novos na chave institucional', () => {
    expect(migrationSql).toContain('enforce_user_keys boolean not null default false');
    expect(migrationSql).toContain("shared_campus_uasgs text[] not null default array['158366']::text[]");
    expect(migrationSql).toContain("shared_org_slugs text[] not null default array['ifrn-cn']::text[]");
  });

  it('guarda a chave no Vault e só o service role lê o valor', () => {
    expect(migrationSql).toContain('vault.create_secret(');
    expect(migrationSql).toContain('join vault.decrypted_secrets s on s.id = k.vault_secret_id');
    expect(migrationSql).toContain('revoke all on function public.ai_resolver_chave_gemini(uuid) from public, anon, authenticated;');
    expect(migrationSql).toContain('grant execute on function public.ai_resolver_chave_gemini(uuid) to service_role;');
    expect(migrationSql).toContain('revoke insert, update, delete on public.ai_user_api_keys from authenticated;');
    expect(migrationSql).not.toMatch(/raise notice[^;]*p_api_key/i);
  });

  it('o status devolvido ao navegador não inclui a chave', () => {
    const statusFn = migrationSql.slice(
      migrationSql.indexOf('function public.ai_minha_chave_status()'),
      migrationSql.indexOf('function public.ai_salvar_minha_chave('),
    );
    expect(statusFn).toContain("'key_hint', v_key.key_hint");
    expect(statusFn).not.toContain('decrypted_secret');
  });

  it.each(AI_FUNCTIONS)('%s resolve a chave do usuário antes de chamar o Gemini', (name) => {
    const source = read(`supabase/functions/${name}/index.ts`);
    expect(source).toMatch(/from ["']\.\.\/_shared\/gemini_key\.ts["']/);
    expect(source).toMatch(/resolveGeminiKeyFor(Request|User)\(/);
  });

  it('o worker de PDF não usa o OpenRouter institucional para quem tem chave própria', () => {
    const worker = read('supabase/functions/process-pdf-worker/index.ts');
    expect(worker).toContain('contextAllowsSharedFallbacks()');
    expect(read('supabase/functions/_shared/process_pdf_shared.ts')).toContain('contextGeminiKey(GEMINI_API_KEY)');
  });

  it('o registro de tokens marca quando a extração usou a chave própria', () => {
    const shared = read('supabase/functions/_shared/process_pdf_shared.ts');
    expect(shared).toMatch(/keySource: geminiApiKey === GEMINI_API_KEY \? "siages"/);
  });
});
