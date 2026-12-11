// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  formatFailedPlanUnit,
  selectTargetUnitsForBatch,
  summarizeBatchRuns,
  type BatchRunRow,
} from '@/lib/suapPlanBatch';
import { SUAP_PLAN_UNITS } from '@/lib/suapPlanUnits';

describe('suapPlanBatch', () => {
  it('resume o lote com falhas detalhadas (sigla, campus, unidade e motivo) e usa sempre a última tentativa de cada unidade', () => {
    const runs: BatchRunRow[] = [
      { suap_unit_code: '19', status: 'success', started_at: '2026-12-11T11:44:31Z' },
      {
        suap_unit_code: '15',
        status: 'failed',
        started_at: '2026-12-11T11:44:32Z',
        error_code: 'SYNC_FAILED',
        error_message: 'Nenhuma atividade do Plano 8 foi encontrada no SUAP.',
      },
      {
        suap_unit_code: '42',
        status: 'failed',
        started_at: '2026-12-11T11:44:33Z',
        error_code: 'SYNC_FAILED',
        error_message: 'SUAP retornou HTTP 502 ao consultar a unidade.',
      },
      {
        suap_unit_code: '23',
        status: 'failed',
        started_at: '2026-12-11T11:44:34Z',
        error_code: 'SYNC_FAILED',
        error_message: 'Timeout',
      },
      // Reprocessamento bem-sucedido da unidade 23 deve substituir a falha anterior
      { suap_unit_code: '23', status: 'preview', started_at: '2026-12-11T11:48:00Z' },
    ];

    const summary = summarizeBatchRuns(runs, 4);
    expect(summary.status).toBe('partial');
    expect(summary.completedCount).toBe(4);
    expect(summary.successCount).toBe(1);
    expect(summary.previewCount).toBe(1);
    expect(summary.failedCount).toBe(2);
    expect(summary.failedUnits).toEqual([
      {
        suapUnitCode: '15',
        unitCode: 'DG/MC',
        unitLabel: 'Macau',
        campusUasg: '158375',
        errorCode: 'SYNC_FAILED',
        error: 'Nenhuma atividade do Plano 8 foi encontrada no SUAP.',
      },
      {
        suapUnitCode: '42',
        unitCode: 'DG/SM',
        unitLabel: 'São Miguel',
        campusUasg: '158897',
        errorCode: 'SYNC_FAILED',
        error: 'SUAP retornou HTTP 502 ao consultar a unidade.',
      },
    ]);
  });

  it('no avanço normal do lote, não repete unidades que já falharam em blocos anteriores', () => {
    const firstFour = SUAP_PLAN_UNITS.slice(0, 4).map((unit) => unit.value);
    const runs: BatchRunRow[] = firstFour.map((unitCode, index) => ({
      suap_unit_code: unitCode,
      status: 'failed',
      started_at: `2026-12-11T11:44:0${index}Z`,
      error_message: 'Erro determinístico',
    }));

    const pending = selectTargetUnitsForBatch({ runs, retryFailed: false });
    expect(pending).toHaveLength(SUAP_PLAN_UNITS.length - 4);
    for (const failedCode of firstFour) {
      expect(pending).not.toContain(failedCode);
    }
  });

  it('no reprocessamento de falhas, seleciona somente as unidades com falha e respeita a fila unitCodes', () => {
    const runs: BatchRunRow[] = [
      { suap_unit_code: '19', status: 'success', started_at: '2026-12-11T11:44:01Z' },
      { suap_unit_code: '15', status: 'failed', started_at: '2026-12-11T11:44:02Z', error_message: 'Erro 15' },
      { suap_unit_code: '23', status: 'failed', started_at: '2026-12-11T11:44:03Z', error_message: 'Erro 23' },
      { suap_unit_code: '42', status: 'failed', started_at: '2026-12-11T11:44:04Z', error_message: 'Erro 42' },
    ];

    expect(selectTargetUnitsForBatch({ runs, retryFailed: true })).toEqual(['15', '23', '42']);
    // Ignora unidade 19 (já teve sucesso) e mantém apenas as falhas solicitadas na fila
    expect(selectTargetUnitsForBatch({ runs, retryFailed: true, unitCodes: ['19', '42', '15', '42'] })).toEqual(['42', '15']);
  });

  it('formata a identificação da unidade e o motivo da falha de forma legível', () => {
    expect(formatFailedPlanUnit({
      suapUnitCode: '15',
      unitCode: 'DG/MC',
      unitLabel: 'Macau',
      error: 'SUAP retornou HTTP 502 ao consultar a unidade.',
    })).toBe('DG/MC — Macau (unidade 15): SUAP retornou HTTP 502 ao consultar a unidade.');
  });
});
