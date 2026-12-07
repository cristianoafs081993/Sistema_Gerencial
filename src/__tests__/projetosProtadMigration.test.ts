// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const migrationSql = readFileSync(join(process.cwd(), 'supabase/migrations/20261207160000_projetos_protad.sql'), 'utf8');

describe('migration do módulo Projetos (ProTAD)', () => {
  it('registra a tela e limita o acesso a quem tem a tela projetos ou é superadmin', () => {
    expect(migrationSql).toContain("values ('projetos', 'projetos', 'ProTAD', '/projetos', 10, false, true)");
    expect(migrationSql).toContain("and p.screen_id = 'projetos'");
    expect(migrationSql).toContain('select public.is_superadmin_jwt()');
    expect(migrationSql).toContain('using (public.projetos_pode_acessar()) with check (public.projetos_pode_acessar())');
    expect(migrationSql).toContain("execute format('revoke all on public.%I from anon, authenticated', t)");
  });

  it('carrega as 16 metas com valores que somam o valor global de R$ 821.789,47', () => {
    const metas = [...migrationSql.matchAll(/'(\d{4}-\d{2}-\d{2})', '(\d{4}-\d{2}-\d{2})', (\d+\.\d{2}), (\d+)\)/g)];
    expect(metas).toHaveLength(16);
    const total = metas.reduce((sum, match) => sum + Number(match[3]), 0);
    expect(total.toFixed(2)).toBe('821789.47');
  });

  it('carrega as parcelas de desembolso e os 30 indicadores', () => {
    expect(migrationSql).toContain("(1, '2026-12-15', '15/12/2026', 236100.00)");
    expect(migrationSql).toContain("(2, '2027-02-01', 'fevereiro/2027', 585689.47)");
    expect(migrationSql.match(/\('(SIAGES|AMARES|SGCE)', 'I\d+'|\(null, 'I\d+'/g)).toHaveLength(30);
  });

  it('não grava dados pessoais da equipe (CPF, telefone)', () => {
    expect(migrationSql).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
    expect(migrationSql).not.toMatch(/\(84\)/);
  });
});
