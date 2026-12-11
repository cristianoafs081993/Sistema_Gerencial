import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  sync: vi.fn(),
  retryFailed: vi.fn(),
}));

vi.mock('@/services/suapPlanSyncService', () => ({
  suapPlanSyncService: {
    status: mocks.status,
    sync: mocks.sync,
    syncAll: vi.fn(),
    retryFailed: mocks.retryFailed,
    connect: vi.fn(),
    connectCookie: vi.fn(),
    apply: vi.fn(),
    applyBatch: vi.fn(),
    disconnect: vi.fn(),
  },
}));

import { SuapPlanSyncCard } from '../SuapPlanSyncCard';

describe('SuapPlanSyncCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.status.mockResolvedValue({ run: null, batch: null });
    mocks.sync.mockRejectedValue(new Error('Conecte-se ao SUAP para sincronizar.'));
  });

  it('sincroniza sozinho só uma vez, mesmo quando a página redesenha com um novo onSynced', async () => {
    const { rerender } = render(<SuapPlanSyncCard campusUasg="158366" onSynced={() => undefined} />);
    await waitFor(() => expect(mocks.sync).toHaveBeenCalledTimes(1));

    for (let index = 0; index < 5; index += 1) {
      rerender(<SuapPlanSyncCard campusUasg="158366" onSynced={() => undefined} />);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mocks.sync).toHaveBeenCalledTimes(1);
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });

  it('volta a sincronizar quando o campus muda', async () => {
    const { rerender } = render(<SuapPlanSyncCard campusUasg="158366" onSynced={() => undefined} />);
    await waitFor(() => expect(mocks.sync).toHaveBeenCalledTimes(1));

    rerender(<SuapPlanSyncCard campusUasg="158368" onSynced={() => undefined} />);
    await waitFor(() => expect(mocks.sync).toHaveBeenCalledTimes(2));
    expect(mocks.sync).toHaveBeenLastCalledWith(undefined, '158368');
  });

  it('mostra quem falhou e o motivo no último lote e permite refazer só as unidades com falha', async () => {
    const partialStatus = {
      run: null,
      batch: {
        id: 'batch-1',
        status: 'partial',
        requested_count: 44,
        success_count: 42,
        failed_count: 2,
        preview_count: 0,
        started_at: '2026-12-11T11:44:30Z',
        failedUnits: [
          { suapUnitCode: '15', unitCode: 'DG/MC', unitLabel: 'Macau', error: 'HTTP 502 no SUAP.' },
          { suapUnitCode: '42', unitCode: 'DG/SM', unitLabel: 'São Miguel', error: 'Sem permissão.' },
        ],
      },
    };
    const recoveredStatus = {
      run: { id: 'run-ok', status: 'success' },
      batch: {
        id: 'batch-1',
        status: 'success',
        requested_count: 44,
        success_count: 44,
        failed_count: 0,
        preview_count: 0,
        started_at: '2026-12-11T11:44:30Z',
        failedUnits: [],
      },
    };
    mocks.status.mockResolvedValue(partialStatus);
    mocks.sync.mockResolvedValue({ status: 'success' });
    mocks.retryFailed.mockImplementation(async () => {
      mocks.status.mockResolvedValue(recoveredStatus);
      return {
        status: 'success',
        batchId: 'batch-1',
        failedCount: 0,
        failedUnits: [],
        remainingRetryUnits: [],
      };
    });

    const onSynced = vi.fn();
    render(<SuapPlanSyncCard campusUasg="158366" onSynced={onSynced} />);

    await waitFor(() => expect(screen.getByText(/DG\/MC — Macau \(unidade 15\): HTTP 502 no SUAP\./)).toBeInTheDocument());
    expect(screen.getByText(/DG\/SM — São Miguel \(unidade 42\): Sem permissão\./)).toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: /Refazer 2 unidades que falharam/i });
    await waitFor(() => expect(retryButton).not.toBeDisabled());
    fireEvent.click(retryButton);

    await waitFor(() => expect(mocks.retryFailed).toHaveBeenCalledWith('batch-1', ['15', '42']));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Refazer 2 unidades que falharam/i })).toBeNull());
  });
});
