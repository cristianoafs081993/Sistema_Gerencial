import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  sync: vi.fn(),
}));

vi.mock('@/services/suapPlanSyncService', () => ({
  suapPlanSyncService: {
    status: mocks.status,
    sync: mocks.sync,
    syncAll: vi.fn(),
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
});
