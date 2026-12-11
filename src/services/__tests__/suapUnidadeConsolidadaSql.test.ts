// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { getConsolidatedSuapPlanUnitsForCampus } from '@/lib/suapPlanUnits';

/**
 * A função SQL `suap_unidade_consolidada_do_campus` (migrations 20261209145135 e 20261211110000) repete o mapa de
 * `getConsolidatedSuapPlanUnitsForCampus`. Se uma unidade SUAP ou UG mudar no TypeScript, este teste
 * falha até que a função do banco ganhe uma migration nova com o mesmo mapa.
 */
describe('suap_unidade_consolidada_do_campus (SQL) x suapPlanUnits.ts', () => {
  // Vale a última migration que redefine a função.
  const pasta = path.resolve(__dirname, '../../../supabase/migrations');
  const sql = fs.readdirSync(pasta)
    .filter((nome) => nome.endsWith('.sql'))
    .sort()
    .map((nome) => fs.readFileSync(path.join(pasta, nome), 'utf8'))
    .filter((conteudo) => conteudo.includes('FUNCTION public.suap_unidade_consolidada_do_campus'))
    .pop()!;
  const inicio = sql.indexOf('FUNCTION public.suap_unidade_consolidada_do_campus');
  const bloco = sql.slice(inicio, sql.indexOf('$$;', inicio));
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
