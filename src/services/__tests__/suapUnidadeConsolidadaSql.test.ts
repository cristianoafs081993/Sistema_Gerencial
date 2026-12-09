// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { getConsolidatedSuapPlanUnitsForCampus } from '@/lib/suapPlanUnits';

/**
 * A função SQL `suap_unidade_consolidada_do_campus` (migration 20261209145135) repete o mapa de
 * `getConsolidatedSuapPlanUnitsForCampus`. Se uma unidade SUAP ou UG mudar no TypeScript, este teste
 * falha até que a função do banco ganhe uma migration nova com o mesmo mapa.
 */
describe('suap_unidade_consolidada_do_campus (SQL) x suapPlanUnits.ts', () => {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../../../supabase/migrations/20261209145135_saldo_e_execucao_por_campus_rpc.sql'),
    'utf8',
  );
  const bloco = sql.slice(
    sql.indexOf('FUNCTION public.suap_unidade_consolidada_do_campus'),
    sql.indexOf('FUNCTION public.plano_interno_codigo'),
  );
  const mapaSql = new Map(Array.from(bloco.matchAll(/WHEN '(\d+)' THEN '(\d+)'/g)).map(([, uasg, unidade]) => [uasg, unidade]));

  it('mapeia cada campus (e a Reitoria) para a mesma unidade consolidada do TypeScript', () => {
    expect(mapaSql.size).toBe(IFRN_CAMPUSES.length);
    IFRN_CAMPUSES.forEach(({ codigo }) => {
      const unidades = getConsolidatedSuapPlanUnitsForCampus(codigo).map((unit) => unit.value);
      expect(unidades, `UG ${codigo}`).toHaveLength(1);
      expect(mapaSql.get(codigo), `UG ${codigo}`).toBe(unidades[0]);
    });
  });
});
