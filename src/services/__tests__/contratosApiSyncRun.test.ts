// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContratoApiSyncRun } from '@/services/contratosApi';

type RecordedQuery = {
  unidadeCodigo?: string;
  statuses?: string[];
};

const state = vi.hoisted(() => ({
  queries: [] as RecordedQuery[],
  responses: [] as Array<{ data: ContratoApiSyncRun | null; error: unknown }>,
}));

vi.mock('@/lib/supabase', () => {
  const buildQuery = () => {
    const recorded: RecordedQuery = {};
    const query: Record<string, unknown> = {};
    query.select = () => query;
    query.order = () => query;
    query.limit = () => query;
    query.eq = (_column: string, value: string) => {
      recorded.unidadeCodigo = value;
      return query;
    };
    query.in = (_column: string, values: string[]) => {
      recorded.statuses = values;
      return query;
    };
    query.maybeSingle = () => {
      state.queries.push(recorded);
      return Promise.resolve(state.responses.shift() ?? { data: null, error: null });
    };
    return query;
  };
  return { supabase: { from: () => buildQuery() } };
});

import { contratosApiService } from '@/services/contratosApi';

function makeRun(overrides: Partial<ContratoApiSyncRun>): ContratoApiSyncRun {
  return {
    id: 'run-1',
    unidade_codigo: '158366',
    started_at: '2026-12-10T06:00:00Z',
    finished_at: '2026-12-10T06:05:00Z',
    status: 'success',
    contratos_ativos: 10,
    contratos_inativos: 2,
    contratos_upserted: 12,
    empenhos_upserted: 5,
    faturas_upserted: 3,
    error_message: null,
    details: null,
    ...overrides,
  };
}

describe('contratosApiService.getLastSyncRun', () => {
  beforeEach(() => {
    state.queries = [];
    state.responses = [];
  });

  it('retorna a execucao mais recente diretamente quando concluida com sucesso', async () => {
    const latest = makeRun({ id: 'run-ok', status: 'success' });
    state.responses.push({ data: latest, error: null });

    const result = await contratosApiService.getLastSyncRun('158366');

    expect(result).toEqual(latest);
    expect(state.queries).toEqual([{ unidadeCodigo: '158366' }]);
  });

  it('retorna a ultima execucao bem-sucedida quando a mais recente falhou', async () => {
    const failed = makeRun({ id: 'run-err', status: 'error', finished_at: '2026-12-10T06:05:00Z' });
    const previousSuccess = makeRun({ id: 'run-prev', status: 'partial_success', finished_at: '2026-12-09T06:03:00Z' });
    state.responses.push({ data: failed, error: null }, { data: previousSuccess, error: null });

    const result = await contratosApiService.getLastSyncRun('158366');

    expect(result).toEqual(previousSuccess);
    expect(state.queries).toEqual([
      { unidadeCodigo: '158366' },
      { unidadeCodigo: '158366', statuses: ['success', 'partial_success'] },
    ]);
  });

  it('faz fallback para a execucao mais recente quando nao existe execucao anterior bem-sucedida', async () => {
    const failed = makeRun({ id: 'run-err', status: 'error' });
    state.responses.push({ data: failed, error: null }, { data: null, error: null });

    const result = await contratosApiService.getLastSyncRun('158366');

    expect(result).toEqual(failed);
    expect(state.queries).toHaveLength(2);
  });

  it('mantem o status running quando uma sincronizacao esta em andamento', async () => {
    const running = makeRun({ id: 'run-now', status: 'running', finished_at: null });
    state.responses.push({ data: running, error: null });

    const result = await contratosApiService.getLastSyncRun('158366');

    expect(result).toEqual(running);
    expect(state.queries).toHaveLength(1);
  });
});
