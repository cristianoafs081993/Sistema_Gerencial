import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { useAuth } from '@/contexts/AuthContext';
import UsoSistema from '@/pages/UsoSistema';
import { fetchUsageReport, type UsageReport } from '@/services/usageReportService';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/components/HeaderParts', () => ({ HeaderActions: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/services/usageReportService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/usageReportService')>()),
  fetchUsageReport: vi.fn(),
}));

// O jsdom não tem ResizeObserver (usado pelo ResponsiveContainer do Recharts).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const report: UsageReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  generated_at: '2026-11-30T15:00:00Z',
  summary: {
    registered_users: 10, active_users: 4, new_users: 2, returning_users: 3, sessions: 12, active_seconds: 7200,
    avg_session_active_seconds: 600, logins: 9, screen_visits: 40, feature_uses: 15, extension_uses: 30,
    extension_users: 2, errors: 1, saved_minutes: 90, automation_runs: 6,
  },
  by_campus: [{ campus_uasg: '158366', registered_users: 4, active_users: 2, sessions: 5, active_seconds: 3600, screen_visits: 10, extension_uses: 0, errors: 1, saved_minutes: 30 }],
  daily: [{ day: '2026-11-30', active_users: 4, active_seconds: 7200 }],
  weekly_by_campus: [],
  by_screen: [{ screen_id: 'empenhos', users: 3, visits: 20, active_seconds: 3600 }],
  by_feature: [
    { source: 'web', kind: 'edge_function', name: 'gerar-etp-comprasnet', users: 1, uses: 4, failures: 1, avg_duration_ms: 2500, max_duration_ms: 4000 },
    { source: 'extension', kind: 'palette_command', name: 'encdg', users: 2, uses: 30, failures: 0, avg_duration_ms: 0, max_duration_ms: 0 },
  ],
  extension_by_context: [{ context: 'suap', kind: 'palette_command', users: 2, uses: 30 }],
  errors_top: [{ kind: 'js_error', screen_id: 'empenhos', message: 'TypeError: x', occurrences: 1, users: 1, last_at: '2026-11-30T12:00:00Z' }],
  by_user: [{
    user_id: 'u1', email: 'a@ifrn.edu.br', campus_uasg: '158366', sessions: 5, active_seconds: 3600, active_days: 3, active_weeks: 2,
    screens_used: 4, extension_uses: 30, first_seen_at: '2026-11-01T12:00:00Z', last_active_day: '2026-11-30',
    first_feature_at: '2026-11-03T12:00:00Z', logins: 4, saved_minutes: 30,
  }],
  devices: [],
  hourly: [],
};

describe('UsoSistema', () => {
  it('mostra indicadores, modulos, extensao, erros e usuarios ao superadmin', async () => {
    vi.mocked(useAuth).mockReturnValue({ isSuperAdmin: true } as never);
    vi.mocked(fetchUsageReport).mockResolvedValue(report);
    render(<MemoryRouter><UsoSistema /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('4 de 10')).toBeInTheDocument());
    expect(screen.getByText(/Adoção de 40%/)).toBeInTheDocument();
    expect(screen.getAllByText('Empenhos').length).toBeGreaterThan(0);
    expect(screen.getByText('encdg')).toBeInTheDocument();
    expect(screen.getByText('Por sistema: SUAP 30')).toBeInTheDocument();
    expect(screen.getByText('TypeError: x')).toBeInTheDocument();
    expect(screen.getByText('a@ifrn.edu.br')).toBeInTheDocument();
    expect(screen.getByText('2 d')).toBeInTheDocument();
  });

  it('bloqueia quem nao e superadmin', () => {
    vi.mocked(useAuth).mockReturnValue({ isSuperAdmin: false } as never);
    render(<MemoryRouter><UsoSistema /></MemoryRouter>);
    expect(screen.getByText('Acesso restrito ao superadministrador.')).toBeInTheDocument();
  });
});
