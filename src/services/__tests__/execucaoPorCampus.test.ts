// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import {
  buildExecucaoPorCampus,
  type AtividadeExecucaoRow,
  type EmpenhoExecucaoRow,
} from '@/services/execucaoPorCampus';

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
  numero: '2026NE000001',
  valor: 0,
  valor_liquidado: 0,
  valor_liquidado_oficial: null,
  origem_recurso: '231796',
  natureza_despesa: '339039',
  plano_interno: 'L20RLP01ADN',
  status: 'pendente',
  ...overrides,
});

const desc = (campus: string, valor: number, origem = '231796') => ({
  campus_uasg: campus, dimensao: 'AD', origem_recurso: origem, plano_interno: null, descricao: null, valor,
});

describe('execução por campus (mapa de calor da PROAD)', () => {
  it('reproduz os velocímetros: empenhado e liquidado sobre o descentralizado, com as regras do card', () => {
    const [cn] = buildExecucaoPorCampus({
      atividades: [atv({ valor_total: 1000 }), atv({ suap_unit_code: '25', valor_total: 9999 })],
      empenhos: [
        emp({ numero: '2026NE000001', valor: 600, valor_liquidado_oficial: 300, valor_liquidado: 999 }),
        emp({ numero: '2026NE000002', valor: 200, valor_liquidado: 50 }),
        emp({ numero: '2026NE000003', valor: 700, origem_recurso: '999999' }), // TED fora do plano
        emp({ numero: '2026NE000004', valor: 500, status: 'cancelado' }),
        emp({ numero: '2026NE000005', valor: 400, natureza_despesa: '319011' }), // pessoal
        emp({ numero: '2026NE000006', valor: 100, origem_recurso: '230446' }),
      ],
      descentralizacoes: [desc('158366', 900), desc('158366', 100), desc('158366', 5000, '230446')],
    });

    expect(cn).toMatchObject({
      campusUasg: '158366',
      descentralizado: 1000,
      empenhado: 800,
      liquidado: 350,
      percentualEmpenhado: 80,
      percentualLiquidado: 35,
    });
  });

  it('usa o saldo das contas quando importado e o documento hábil antes da coluna oficial', () => {
    const [cn] = buildExecucaoPorCampus({
      atividades: [atv({ valor_total: 1000 })],
      empenhos: [emp({ numero: '2026NE000001', valor: 400, valor_liquidado_oficial: 10 })],
      descentralizacoes: [desc('158366', 999)],
      contaSaldos: [{ campus_uasg: '158366', ptres: '231796', valor: 500 }],
      documentosHabeis: [{ id: 'dh1', empenho_numero: '158366264352026NE000001', data_emissao: '2026-03-01', valor_original: 250 }],
    });

    expect(cn).toMatchObject({ descentralizado: 500, liquidado: 250, percentualEmpenhado: 80, percentualLiquidado: 50 });
  });

  it('limita a 100% como o velocímetro, deixa vazio sem descentralização e tira a PROAD', () => {
    const result = buildExecucaoPorCampus({
      atividades: [
        atv({ valor_total: 1000 }),
        atv({ campus_uasg: '158371', suap_unit_code: '13', valor_total: 1000 }),
        atv({ campus_uasg: '158155', suap_unit_code: '5', valor_total: 1000 }),
      ],
      empenhos: [
        emp({ valor: 300 }),
        emp({ campus_uasg: '158371', valor: 100 }),
        emp({ campus_uasg: '158155', valor: 100 }),
      ],
      descentralizacoes: [desc('158366', 200), desc('158155', 50)],
    });

    expect(result.map((item) => item.campusUasg)).toEqual(['158366', '158371']);
    expect(result[0]).toMatchObject({ percentualEmpenhado: 100 });
    expect(result[1]).toMatchObject({ descentralizado: 0, percentualEmpenhado: null, percentualLiquidado: null });
  });

  it('só soma no descentralizado os PTRES do plano do campus (TED e fontes externas ficam de fora)', () => {
    const [cn] = buildExecucaoPorCampus({
      atividades: [atv({ valor_total: 1000 })],
      empenhos: [emp({ valor: 400 }), emp({ numero: '2026NE000002', valor: 9000, origem_recurso: '229503' })],
      descentralizacoes: [desc('158366', 800), desc('158366', 12000, '229503')],
      contaSaldos: [{ campus_uasg: '158366', ptres: '229503', valor: 12000 }],
    });

    expect(cn).toMatchObject({ descentralizado: 800, empenhado: 400, percentualEmpenhado: 50 });
  });
});
