// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildSuapPlanSourceUrl,
  DEFAULT_SUAP_PLAN_UNIT,
  getConsolidatedSuapPlanUnitsForCampus,
  getSuapPlanUnit,
  getSuapPlanUnitForCampus,
  getSuapPlanUnitsForCampus,
  PROAD_SUAP_UNIT,
  parseSuapPlanUnitFromSourceUrl,
  SUAP_PLAN_UNITS,
} from '@/lib/suapPlanUnits';

describe('catálogo do Plano 8 do SUAP', () => {
  it('mantém todas as opções não vazias observadas no seletor do SUAP', () => {
    expect(SUAP_PLAN_UNITS).toHaveLength(44);
    expect(new Set(SUAP_PLAN_UNITS.map((unit) => unit.value)).size).toBe(44);
    expect(getSuapPlanUnit('19')).toMatchObject({ code: 'DG/CN', parentUasg: '158366', kind: 'campus' });
    // DG/MC é Macau (UG 158375) e DG/MO é Mossoró (UG 158365). Estavam trocados e o planejado de um campus caía no outro.
    expect(getSuapPlanUnit('15')).toMatchObject({ code: 'DG/MC', label: 'Macau', parentUasg: '158375' });
    expect(getSuapPlanUnit('23')).toMatchObject({ code: 'DG/MO', label: 'Mossoró', parentUasg: '158365' });
    expect(getSuapPlanUnitForCampus('158375').value).toBe('15');
    expect(getSuapPlanUnitForCampus('158365').value).toBe('23');
    expect(getSuapPlanUnit('5')).toMatchObject({ code: 'PROAD/RE', parentUasg: '158155', kind: 'systemic' });
    expect(getSuapPlanUnit('38')).toMatchObject({ code: 'AUDGE', parentUasg: '158155', kind: 'systemic' });
  });

  it('usa Currais Novos como fallback seguro para UASG desconhecida', () => {
    expect(getSuapPlanUnitForCampus('158366').value).toBe(DEFAULT_SUAP_PLAN_UNIT);
    expect(getSuapPlanUnitForCampus('999999').value).toBe(DEFAULT_SUAP_PLAN_UNIT);
  });

  it('constrói a URL legada de Currais sem query e as demais com query controlada', () => {
    expect(buildSuapPlanSourceUrl('19')).toBe('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/');
    expect(buildSuapPlanSourceUrl('15')).toBe('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=15');
    expect(buildSuapPlanSourceUrl('38')).toBe('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=38');
    expect(() => buildSuapPlanSourceUrl('999')).toThrow('Unidade SUAP inválida');
  });

  it('extrai somente a unidade permitida da URL canônica', () => {
    expect(parseSuapPlanUnitFromSourceUrl('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/')).toBe('19');
    expect(parseSuapPlanUnitFromSourceUrl('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=15')).toBe('15');
    expect(parseSuapPlanUnitFromSourceUrl('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=999')).toBeNull();
    expect(parseSuapPlanUnitFromSourceUrl('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=15&next=/')).toBeNull();
    expect(parseSuapPlanUnitFromSourceUrl('https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/#x')).toBeNull();
    expect(parseSuapPlanUnitFromSourceUrl('https://malicioso.example/plan_estrategico/plano_concluido/8/?unidade_gestora=15')).toBeNull();
  });

  it('faz round-trip de todas as unidades sem alterar a URL legada de Currais', () => {
    for (const unit of SUAP_PLAN_UNITS) {
      expect(parseSuapPlanUnitFromSourceUrl(buildSuapPlanSourceUrl(unit.value))).toBe(unit.value);
    }

    expect(buildSuapPlanSourceUrl(DEFAULT_SUAP_PLAN_UNIT)).not.toContain('unidade_gestora=');
    expect(parseSuapPlanUnitFromSourceUrl(buildSuapPlanSourceUrl(DEFAULT_SUAP_PLAN_UNIT))).toBe(DEFAULT_SUAP_PLAN_UNIT);
  });

  it('mantém a unidade de Currais como seleção de campus para sua UASG', () => {
    expect(getSuapPlanUnitForCampus('158366')).toMatchObject({
      value: DEFAULT_SUAP_PLAN_UNIT,
      code: 'DG/CN',
      parentUasg: '158366',
      kind: 'campus',
    });
  });
});

describe('campi com UG própria no SIAFI', () => {
  it.each([
    ['29', '158882'],
    ['21', '158887'],
    ['43', '158896'],
    ['42', '158897'],
    ['44', '158898'],
  ])('a unidade %s grava o planejamento na UG %s, a mesma das NEs', (unit, uasg) => {
    expect(getSuapPlanUnit(unit)?.parentUasg).toBe(uasg);
    expect(getSuapPlanUnitForCampus(uasg).value).toBe(unit);
  });
});

describe('unidades por UG', () => {
  it('lista as unidades da Reitoria e as três de Currais Novos', () => {
    expect(getSuapPlanUnitsForCampus('158155')).toHaveLength(19);
    expect(getSuapPlanUnitsForCampus('158155').map((unit) => unit.value)).toContain('12');
    expect(getSuapPlanUnitsForCampus('158366').map((unit) => unit.value)).toEqual(['19', '25', '36']);
  });

  it('consolida só a unidade principal e as sistêmicas da UG no planejado do painel', () => {
    expect(getConsolidatedSuapPlanUnitsForCampus('158366').map((unit) => unit.value)).toEqual(['19']);
    expect(getConsolidatedSuapPlanUnitsForCampus('158882').map((unit) => unit.value)).toEqual(['29']);
  });

  // Escopo de 06/12/2026: na Reitoria o SIAGES cobre só a PROAD. Somar as 19 unidades trazia
  // a folha da DIGPE (R$ 891 mi) e o plano das demais pró-reitorias para o painel.
  it('na Reitoria o planejado e a unidade padrão são só os da PROAD', () => {
    expect(getConsolidatedSuapPlanUnitsForCampus('158155').map((unit) => unit.code)).toEqual(['PROAD/RE']);
    expect(getSuapPlanUnitForCampus('158155').value).toBe(PROAD_SUAP_UNIT);
  });

  // Regressão de 27/11/2026: o painel somou Jucurutu e o Polo ao planejado de Currais Novos
  // (R$ 3,41 mi virou R$ 7,12 mi). Nenhuma UG pode consolidar o plano de mais de um campus.
  it.each([...new Set(SUAP_PLAN_UNITS.map((unit) => unit.parentUasg))])(
    'a UG %s consolida no máximo um campus no planejado do painel',
    (uasg) => {
      const campi = getConsolidatedSuapPlanUnitsForCampus(uasg).filter((unit) => unit.kind === 'campus');
      expect(campi.length).toBeLessThanOrEqual(1);
      if (campi.length === 1) expect(campi[0].value).toBe(getSuapPlanUnitForCampus(uasg).value);
    },
  );
});
