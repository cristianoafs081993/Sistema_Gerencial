// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import {
  execucaoPorCampusService,
  montarExecucaoPorCampus,
} from '@/services/execucaoPorCampus';
import {
  montarSaldoADescentralizar,
  saldoADescentralizarService,
  type SaldoADescentralizarRpcRow,
} from '@/services/saldoADescentralizar';

const linha = (overrides: Partial<SaldoADescentralizarRpcRow>): SaldoADescentralizarRpcRow => ({
  campus_uasg: '158372',
  ptres: '231802',
  plano_interno: 'L2994P23AEN',
  planejado_total: 0,
  planejado_custeio: 0,
  planejado_capital: 0,
  descentralizado_total: 0,
  descentralizado_custeio: 0,
  descentralizado_capital: 0,
  sem_descentralizacao: false,
  ...overrides,
});

describe('montarSaldoADescentralizar', () => {
  it('soma os planos internos na célula do PTRES e guarda o detalhe por PI', () => {
    const campi = montarSaldoADescentralizar([
      linha({ plano_interno: 'L2994P23AEN', planejado_total: '60000', planejado_custeio: '60000', descentralizado_total: '60000', descentralizado_custeio: '60000' }),
      linha({ plano_interno: 'L2994P19ENN', planejado_total: 40000, planejado_custeio: 40000, descentralizado_total: 10000, descentralizado_custeio: 10000 }),
      linha({ ptres: '231796', plano_interno: 'L20RLP01ADN', planejado_total: 5, planejado_capital: 5 }),
    ]);

    expect(campi).toHaveLength(1);
    expect(campi[0]).toMatchObject({ campusUasg: '158372', nome: 'Santa Cruz', semDescentralizacao: false });
    const [ptres231796, ptres231802] = campi[0].celulas;
    expect(ptres231796.ptres).toBe('231796');
    expect(ptres231802.planejado).toEqual({ total: 100000, custeio: 100000, capital: 0 });
    expect(ptres231802.descentralizado).toEqual({ total: 70000, custeio: 70000, capital: 0 });
    expect(ptres231802.pis?.map((pi) => pi.planoInterno)).toEqual(['L2994P19ENN', 'L2994P23AEN']);
    expect(ptres231802.pis?.[1].descentralizado.total).toBe(60000);
  });

  it('deixa de fora a Reitoria e UGs que não são campus, e marca campus sem descentralização', () => {
    const campi = montarSaldoADescentralizar([
      linha({ campus_uasg: '158155', planejado_total: 10 }),
      linha({ campus_uasg: '999999', planejado_total: 10 }),
      linha({ campus_uasg: '158371', planejado_total: 10, sem_descentralizacao: true }),
    ]);
    expect(campi.map((campus) => campus.campusUasg)).toEqual(['158371']);
    expect(campi[0].semDescentralizacao).toBe(true);
  });
});

describe('montarExecucaoPorCampus', () => {
  it('calcula os percentuais limitados a 100% e some com campus sem movimento e com a Reitoria', () => {
    const itens = montarExecucaoPorCampus([
      { campus_uasg: '158371', descentralizado: '1000', empenhado: '250.5', liquidado: 100 },
      { campus_uasg: '158372', descentralizado: 100, empenhado: 300, liquidado: 50 },
      { campus_uasg: '158373', descentralizado: 0, empenhado: 0, liquidado: 0 },
      { campus_uasg: '158155', descentralizado: 999, empenhado: 999, liquidado: 999 },
    ]);

    expect(itens.map((item) => item.campusUasg)).toEqual(['158371', '158372']);
    expect(itens[0]).toMatchObject({ nome: 'Apodi', descentralizado: 1000, empenhado: 250.5, percentualEmpenhado: 25.05, percentualLiquidado: 10 });
    expect(itens[1]).toMatchObject({ percentualEmpenhado: 100, percentualLiquidado: 50 });
  });

  it('campus com empenho e sem descentralização fica sem percentual', () => {
    const [item] = montarExecucaoPorCampus([{ campus_uasg: '158371', descentralizado: 0, empenhado: 10, liquidado: 0 }]);
    expect(item.percentualEmpenhado).toBeNull();
    expect(item.percentualLiquidado).toBeNull();
  });
});

describe('leitura pelas funções do banco', () => {
  beforeEach(() => rpc.mockReset());

  it('a matriz chama saldo_a_descentralizar_por_pi ordenada e paginada, sem baixar tabelas', async () => {
    const consulta = {
      order: vi.fn((..._args: unknown[]) => consulta),
      range: vi.fn(async (..._args: unknown[]) => ({ data: [linha({ planejado_total: 10 })], error: null })),
    };
    rpc.mockReturnValue(consulta);

    const campi = await saldoADescentralizarService.getAll();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('saldo_a_descentralizar_por_pi');
    expect(consulta.order.mock.calls.map(([coluna]) => coluna)).toEqual(['campus_uasg', 'ptres', 'plano_interno']);
    expect(consulta.range).toHaveBeenCalledWith(0, 999);
    expect(campi[0].celulas[0].planejado.total).toBe(10);
  });

  it('o mapa de execução chama execucao_por_campus', async () => {
    rpc.mockResolvedValue({ data: [{ campus_uasg: '158371', descentralizado: 10, empenhado: 5, liquidado: 1 }], error: null });
    const itens = await execucaoPorCampusService.getAll();
    expect(rpc).toHaveBeenCalledWith('execucao_por_campus');
    expect(itens).toHaveLength(1);
  });

  it('propaga o erro do banco em vez de mostrar um mapa vazio', async () => {
    const error = { code: '42501', message: 'permission denied' };
    rpc.mockResolvedValue({ data: null, error });
    await expect(execucaoPorCampusService.getAll()).rejects.toBe(error);

    const consulta = { order: vi.fn(() => consulta), range: vi.fn(async () => ({ data: null, error })) };
    rpc.mockReturnValue(consulta);
    await expect(saldoADescentralizarService.getAll()).rejects.toBe(error);
  });
});
