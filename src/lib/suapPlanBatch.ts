import { getSuapPlanUnit, SUAP_PLAN_UNITS } from './suapPlanUnits.ts';

export type BatchRunRow = {
  suap_unit_code: string | null;
  status: string;
  started_at: string;
  error_code?: string | null;
  error_message?: string | null;
};

export type FailedBatchUnit = {
  suapUnitCode: string;
  unitCode: string;
  unitLabel: string;
  campusUasg: string;
  errorCode: string | null;
  error: string;
};

export type BatchSummary = {
  status: 'running' | 'preview' | 'success' | 'partial' | 'failed';
  requestedCount: number;
  completedCount: number;
  remainingCount: number;
  successCount: number;
  failedCount: number;
  previewCount: number;
  failedUnits: FailedBatchUnit[];
};

export function getLatestRunsByUnit(runs: BatchRunRow[]): Map<string, BatchRunRow> {
  const latestRuns = new Map<string, BatchRunRow>();
  const ordered = [...runs].sort((left, right) =>
    new Date(String(right.started_at)).getTime() - new Date(String(left.started_at)).getTime(),
  );
  for (const run of ordered) {
    const unitCode = String(run.suap_unit_code ?? '').trim();
    if (unitCode && !latestRuns.has(unitCode)) {
      latestRuns.set(unitCode, run);
    }
  }
  return latestRuns;
}

export function summarizeBatchRuns(
  runs: BatchRunRow[],
  requestedCountInput?: number | null,
): BatchSummary {
  const latestRuns = getLatestRunsByUnit(runs);
  let failed = 0;
  let previews = 0;
  let successful = 0;
  const failedUnits: FailedBatchUnit[] = [];

  for (const [suapUnitCode, run] of latestRuns.entries()) {
    if (run.status === 'failed') {
      failed += 1;
      const unit = getSuapPlanUnit(suapUnitCode);
      failedUnits.push({
        suapUnitCode,
        unitCode: unit?.code ?? suapUnitCode,
        unitLabel: unit?.label ?? '',
        campusUasg: unit?.parentUasg ?? '',
        errorCode: run.error_code ? String(run.error_code) : null,
        error: String(run.error_message || '').trim() || 'Falha não detalhada pelo servidor.',
      });
    } else if (run.status === 'preview') {
      previews += 1;
    } else if (run.status === 'success') {
      successful += 1;
    }
  }

  failedUnits.sort((left, right) => left.unitCode.localeCompare(right.unitCode, 'pt-BR'));

  const requestedCount = Number(requestedCountInput ?? SUAP_PLAN_UNITS.length);
  const completedCount = failed + previews + successful;
  const status: BatchSummary['status'] = completedCount < requestedCount
    ? 'running'
    : failed === completedCount
      ? 'failed'
      : failed > 0
        ? 'partial'
        : previews > 0
          ? 'preview'
          : successful === completedCount
            ? 'success'
            : 'running';

  return {
    status,
    requestedCount,
    completedCount,
    remainingCount: Math.max(requestedCount - completedCount, 0),
    successCount: successful,
    failedCount: failed,
    previewCount: previews,
    failedUnits,
  };
}

export function selectTargetUnitsForBatch(params: {
  runs: BatchRunRow[];
  retryFailed?: boolean;
  unitCodes?: string[];
}): string[] {
  const latestRuns = getLatestRunsByUnit(params.runs);
  const allUnitCodes = SUAP_PLAN_UNITS.map((unit) => unit.value);

  if (params.retryFailed) {
    const failedSet = new Set(
      [...latestRuns.entries()]
        .filter(([, run]) => run.status === 'failed')
        .map(([unitCode]) => unitCode),
    );
    if (Array.isArray(params.unitCodes) && params.unitCodes.length > 0) {
      return [...new Set(params.unitCodes.map((code) => String(code ?? '').trim()))]
        .filter((code) => failedSet.has(code));
    }
    return allUnitCodes.filter((code) => failedSet.has(code));
  }

  // No avanço normal do lote, unidades já concluídas (inclusive com falha) não são
  // repetidas em blocos seguintes; falhas ficam listadas para reprocessamento explícito.
  const attemptedUnits = new Set(
    [...latestRuns.entries()]
      .filter(([, run]) => run.status === 'preview' || run.status === 'success' || run.status === 'failed')
      .map(([unitCode]) => unitCode),
  );
  return allUnitCodes.filter((unitCode) => !attemptedUnits.has(unitCode));
}

export function formatFailedPlanUnit(unit: Pick<FailedBatchUnit, 'suapUnitCode' | 'unitCode' | 'unitLabel' | 'error'>): string {
  const code = String(unit.unitCode || '').trim();
  const label = String(unit.unitLabel || '').trim();
  const suapId = String(unit.suapUnitCode || '').trim();
  const identity = code && label
    ? `${code} — ${label} (unidade ${suapId})`
    : code
      ? `${code} (unidade ${suapId})`
      : `Unidade ${suapId}`;
  const reason = String(unit.error || '').trim() || 'Motivo não informado.';
  return `${identity}: ${reason}`;
}
