// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { buildExecucaoPorCampus, type AtividadeExecucaoRow, type EmpenhoExecucaoRow } from '@/services/execucaoPorCampus';

const atv = (overrides: Partial<AtividadeExecucaoRow>): AtividadeExecucaoRow => ({
  campus_uasg: '158366',
  suap_unit_code: '19',
  sync_source: 'suap_plan_8',
  sync_active: true,
  valor_total: 0,
  origem_recurso: '231796',
  ...overrides,
});

const emp = (overrides: Partial<EmpenhoExecucaoRow>): EmpenhoExecucaoRow => ({
  campus_uasg: '158366',
  valor: 0,
  valor_liquidado: 0,
  valor_liquidado_oficial: null,
  origem_recurso: '231796',
  natureza_despesa: '339039',
  plano_interno: 'L20RLP01ADN',
  status: 'pendente',
  ...overrides,
});

describe('execução por campus (mapa de calor da PROAD)', () => {
  it('aplica as regras do painel de cada campus: plano próprio, sem folha, sem TED, sem cancelada', () => {
    const result = buildExecucaoPorCampus(
      [
        atv({ valor_total: 1000 }),
        atv({ suap_unit_code: '25', valor_total: 9999 }), // Jucurutu: não entra em Currais Novos
        atv({ sync_active: false, valor_total: 5000 }),
      ],
      [
        emp({ valor: 600, valor_liquidado_oficial: 300, valor_liquidado: 999 }),
        emp({ valor: 200, valor_liquidado: 50 }),
        emp({ valor: 700, origem_recurso: '999999' }), // TED fora do plano
        emp({ valor: 500, status: 'cancelado' }),
        emp({ valor: 400, natureza_despesa: '319011' }), // pessoal
        emp({ valor: 100, origem_recurso: '230446' }),
      ],
    );

    expect(result).toEqual([
      expect.objectContaining({
        campusUasg: '158366',
        nome: 'Currais Novos',
        planejado: 1000,
        empenhado: 800,
        liquidado: 350,
        percentualEmpenhado: 80,
        percentualLiquidado: 43.75,
      }),
    ]);
  });

  it('na Reitoria usa só o plano e os empenhos da PROAD', () => {
    const result = buildExecucaoPorCampus(
      [
        atv({ campus_uasg: '158155', suap_unit_code: '5', valor_total: 1000 }),
        atv({ campus_uasg: '158155', suap_unit_code: '6', valor_total: 900000, origem_recurso: '171158' }),
        atv({ campus_uasg: '158155', suap_unit_code: '2', valor_total: 5000 }),
      ],
      [
        emp({ campus_uasg: '158155', valor: 500, valor_liquidado_oficial: 250 }),
        emp({ campus_uasg: '158155', valor: 3000, plano_interno: 'L20RLP19ENN' }),
      ],
    );

    expect(result).toEqual([
      expect.objectContaining({
        campusUasg: '158155',
        nome: 'PROAD (Reitoria)',
        planejado: 1000,
        empenhado: 500,
        percentualEmpenhado: 50,
        percentualLiquidado: 50,
      }),
    ]);
  });

  it('deixa o percentual vazio quando falta base e omite campi sem plano nem empenho', () => {
    const result = buildExecucaoPorCampus([], [emp({ campus_uasg: '158371', valor: 100 })]);
    expect(result).toEqual([
      expect.objectContaining({ campusUasg: '158371', planejado: 0, empenhado: 100, percentualEmpenhado: null }),
    ]);
  });
});
