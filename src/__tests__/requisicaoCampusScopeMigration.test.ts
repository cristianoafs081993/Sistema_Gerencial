// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = path.resolve(
  process.cwd(),
  'supabase/migrations/20261210150000_add_campus_scope_to_requisicoes_compra.sql',
);

describe('migration de isolamento por campus nas requisicoes de compra', () => {
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');

  it('adiciona campus_uasg com backfill, default do campus ativo, NOT NULL e FK', () => {
    expect(migrationSql).toContain('ALTER TABLE public.requisicoes_compra');
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS campus_uasg text');
    expect(migrationSql).toContain('SET DEFAULT public.current_user_campus_uasg()');
    expect(migrationSql).toContain('ALTER COLUMN campus_uasg SET NOT NULL');
    expect(migrationSql).toContain('FOREIGN KEY (campus_uasg) REFERENCES public.licitacoes_pncp_uasgs(codigo_uasg)');
    expect(migrationSql).toContain('FROM public.requisicao_compra_empenhos rce');
    expect(migrationSql).toContain('FROM public.user_campus_preferences ucp');
  });

  it('remove policies legadas sem campus_uasg e isola requisicoes, itens e empenhos por campus', () => {
    expect(migrationSql).toContain('DROP POLICY IF EXISTS "requisicoes_compra_rls_org" ON public.requisicoes_compra');
    expect(migrationSql).toContain('DROP POLICY IF EXISTS "requisicoes_compra_rls_org_insert" ON public.requisicoes_compra');
    expect(migrationSql).toContain('CREATE POLICY "Leitura de requisicoes_compra"');
    expect(migrationSql).toContain('CREATE POLICY "Leitura de requisicao_compra_itens"');
    expect(migrationSql).toContain('CREATE POLICY "Leitura de requisicao_compra_empenhos"');
    expect(migrationSql).toContain('AND campus_uasg = public.current_user_campus_uasg()');
    expect(migrationSql).toContain('AND parent.campus_uasg = public.current_user_campus_uasg()');
  });

  it('atualiza save_requisicao_compra para gravar e validar campus_uasg', () => {
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.save_requisicao_compra(');
    expect(migrationSql).toContain("p_requisicao ->> 'campusUasg'");
    expect(migrationSql).toContain('AND e.campus_uasg = v_campus_uasg');
    expect(migrationSql).toContain('AND c.campus_uasg = v_campus_uasg');
    expect(migrationSql).toContain('AND req_row.campus_uasg = v_campus_uasg');
    expect(migrationSql).toContain('org_id, campus_uasg');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.save_requisicao_compra(jsonb, jsonb, uuid) FROM PUBLIC, anon;');
  });
});
