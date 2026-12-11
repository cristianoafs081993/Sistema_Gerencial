import { describe, expect, it } from 'vitest';

import {
  buildDadosAbertosFallbackPatches,
  buildDadosAbertosWindows,
  isDadosAbertosFallbackRun,
  type ContratoApiFallbackRow,
  type DadosAbertosContrato,
} from '@/utils/contratosDadosAbertosFallback';

const row = (overrides: Partial<ContratoApiFallbackRow> = {}): ContratoApiFallbackRow => ({
  id: 'row-1',
  api_contrato_id: 100,
  numero: '00006/2026',
  unidade_codigo: '158155',
  unidade_origem_codigo: '158155',
  fornecedor_documento: '02.852.277/0001-78',
  objeto: 'Limpeza',
  processo: '23421.000001/2026-01',
  vigencia_fim: '2027-01-14',
  valor_global: '841775.90',
  valor_acumulado: '841775.90',
  vigencia_fim_derivada: '2027-01-14',
  situacao_derivada: true,
  ...overrides,
});

const remote = (overrides: Partial<DadosAbertosContrato> = {}): DadosAbertosContrato => ({
  codigoUnidadeGestora: '158155',
  codigoUnidadeGestoraOrigemContrato: '158155',
  numeroContrato: '00006/2026',
  niFornecedor: '02852277000178',
  objeto: 'Limpeza',
  processo: '23421.000001/2026-01',
  dataVigenciaInicial: '2026-01-14T00:00:00',
  dataVigenciaFinal: '2027-01-14T00:00:00',
  valorGlobal: 841775.9,
  valorAcumulado: 841775.9,
  contratoExcluido: false,
  ...overrides,
});

describe('buildDadosAbertosFallbackPatches', () => {
  it('não gera mudança quando o Dados Abertos bate com o SIAGES', () => {
    const result = buildDadosAbertosFallbackPatches([row()], [remote()], '2026-12-11');
    expect(result).toEqual({ patches: [], matched: 1, unmatched: 0 });
  });

  it('estende a vigência por aditivo e limpa o fingerprint para o sync oficial regravar', () => {
    const { patches } = buildDadosAbertosFallbackPatches(
      [row()],
      [remote({ dataVigenciaFinal: '2027-04-30T00:00:00', valorAcumulado: 900000 })],
      '2026-12-11',
    );
    expect(patches).toEqual([
      {
        id: 'row-1',
        values: {
          vigencia_fim: '2027-04-30',
          valor_acumulado: 900000,
          vigencia_fim_derivada: '2027-04-30',
          sync_fingerprint: null,
        },
      },
    ]);
  });

  it('reativa contrato vencido cuja vigência foi prorrogada', () => {
    const { patches } = buildDadosAbertosFallbackPatches(
      [row({ vigencia_fim: '2026-12-01', vigencia_fim_derivada: '2026-12-01', situacao_derivada: false })],
      [remote({ dataVigenciaFinal: '2027-12-01T00:00:00' })],
      '2026-12-11',
    );
    expect(patches[0].values).toMatchObject({ vigencia_fim_derivada: '2027-12-01', situacao_derivada: true });
  });

  it('nunca encurta a vigência derivada do histórico oficial', () => {
    const { patches } = buildDadosAbertosFallbackPatches(
      [row({ vigencia_fim_derivada: '2028-01-14' })],
      [remote()],
      '2026-12-11',
    );
    expect(patches).toEqual([]);
  });

  it('ignora contratos excluídos, ambíguos ou que não existem no SIAGES', () => {
    const result = buildDadosAbertosFallbackPatches(
      [row(), row({ id: 'row-2', numero: '00007/2026' })],
      [
        remote({ dataVigenciaFinal: '2028-01-01T00:00:00', contratoExcluido: true }),
        remote({ numeroContrato: '00007/2026', dataVigenciaFinal: '2028-01-01T00:00:00' }),
        remote({ numeroContrato: '00007/2026', dataVigenciaFinal: '2029-01-01T00:00:00' }),
        remote({ numeroContrato: '00999/2026' }),
      ],
      '2026-12-11',
    );
    expect(result).toEqual({ patches: [], matched: 0, unmatched: 2 });
  });
});

describe('buildDadosAbertosWindows', () => {
  it('divide o período em janelas de até 365 dias, sem buracos', () => {
    const windows = buildDadosAbertosWindows('2024-06-01', '2026-12-11');
    expect(windows[0]).toEqual({ min: '2025-12-12', max: '2026-12-11' });
    expect(windows.at(-1)?.min).toBe('2024-06-01');
    for (let i = 1; i < windows.length; i += 1) {
      const next = new Date(`${windows[i].max}T00:00:00Z`).getTime() + 86400000;
      expect(new Date(next).toISOString().slice(0, 10)).toBe(windows[i - 1].min);
    }
  });
});

describe('isDadosAbertosFallbackRun', () => {
  it('reconhece a execução da reserva pelo details', () => {
    expect(isDadosAbertosFallbackRun({ fallback_source: 'dados_abertos' })).toBe(true);
    expect(isDadosAbertosFallbackRun({ source: 'supabase-cron-daily' })).toBe(false);
    expect(isDadosAbertosFallbackRun(null)).toBe(false);
  });
});
