import * as XLSX from 'xlsx';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));

import {
  buildUsageReportWorkbook,
  campusLabel,
  daysToFirstFeature,
  formatDuration,
  percent,
  screenLabel,
  type UsageReport,
} from '@/services/usageReportService';

const report: UsageReport = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  generated_at: '2026-11-30T15:00:00Z',
  summary: {
    registered_users: 10, active_users: 4, new_users: 2, returning_users: 3, sessions: 12, active_seconds: 7200,
    avg_session_active_seconds: 600, logins: 9, screen_visits: 40, feature_uses: 15, extension_uses: 30,
    extension_users: 2, errors: 1, saved_minutes: 90, automation_runs: 6,
  },
  by_campus: [{ campus_uasg: '158155', registered_users: 4, active_users: 2, sessions: 5, active_seconds: 3600, screen_visits: 10, extension_uses: 0, errors: 1, saved_minutes: 30 }],
  daily: [{ day: '2026-11-30', active_users: 4, active_seconds: 7200 }],
  weekly_by_campus: [{ week_start: '2026-11-30', campus_uasg: '158155', active_users: 2 }],
  by_screen: [{ screen_id: 'empenhos', users: 3, visits: 20, active_seconds: 3600 }],
  by_feature: [
    { source: 'web', kind: 'edge_function', name: 'gerar-etp-comprasnet', users: 1, uses: 4, failures: 1, avg_duration_ms: 2500, max_duration_ms: 4000 },
    { source: 'extension', kind: 'palette_command', name: 'encdg', users: 2, uses: 30, failures: 0, avg_duration_ms: 0, max_duration_ms: 0 },
  ],
  extension_by_context: [{ context: 'suap', kind: 'palette_command', users: 2, uses: 30 }],
  errors_top: [{ kind: 'js_error', screen_id: 'empenhos', message: 'TypeError: x', occurrences: 1, users: 1, last_at: '2026-11-30T12:00:00Z' }],
  by_user: [{
    user_id: 'u1', email: 'a@ifrn.edu.br', campus_uasg: '158155', sessions: 5, active_seconds: 3600, active_days: 3, active_weeks: 2,
    screens_used: 4, extension_uses: 30, first_seen_at: '2026-11-01T12:00:00Z', last_active_day: '2026-11-30',
    first_feature_at: '2026-11-03T12:00:00Z', logins: 4, saved_minutes: 30,
  }],
  devices: [{ device_type: 'desktop', browser: 'Chrome', sessions: 12 }],
  hourly: [{ hour: 9, sessions: 12 }],
};

describe('usageReportService', () => {
  it('formata rotulos e indicadores', () => {
    expect(campusLabel('158366')).toBe('Currais Novos');
    expect(campusLabel(null)).toBe('Sem campus');
    expect(screenLabel('empenhos')).toBe('Empenhos');
    expect(screenLabel('tela-removida')).toBe('tela-removida');
    expect(formatDuration(3725)).toBe('1 h 02 min');
    expect(formatDuration(125)).toBe('2 min');
    expect(formatDuration(40)).toBe('40 s');
    expect(percent(4, 10)).toBe(40);
    expect(percent(1, 0)).toBe(0);
    expect(daysToFirstFeature('2026-11-01T12:00:00Z', '2026-11-03T12:00:00Z')).toBe(2);
    expect(daysToFirstFeature(null, '2026-11-03T12:00:00Z')).toBeNull();
  });

  it('monta a planilha do relatorio final com uma aba por recorte', () => {
    const workbook = buildUsageReportWorkbook(report);
    expect(workbook.SheetNames).toEqual([
      'Resumo', 'Por campus', 'Por módulo', 'Por usuário', 'Extensão', 'Extensão por sistema',
      'Funções e exportações', 'Erros', 'Uso diário', 'Ativos por semana', 'Dispositivos e horários',
    ]);
    const resumo = XLSX.utils.sheet_to_json<{ Indicador: string; Valor: unknown }>(workbook.Sheets.Resumo);
    const valor = (indicador: string) => resumo.find((row) => row.Indicador === indicador)?.Valor;
    expect(valor('Taxa de adoção (%)')).toBe(40);
    expect(valor('Horas de uso ativo')).toBe(2);
    expect(valor('Horas economizadas por automação')).toBe(1.5);

    const funcoes = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets['Funções e exportações']);
    expect(funcoes[0]).toMatchObject({ Nome: 'gerar-etp-comprasnet', Falhas: 1, 'Taxa de falha (%)': 25, 'Duração média (s)': 2.5 });
    const usuarios = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets['Por usuário']);
    expect(usuarios[0]).toMatchObject({ Campus: campusLabel('158155'), 'Dias até o primeiro uso de recurso': 2 });
  });

  it('abas sem dados ganham uma observacao em vez de ficarem em branco', () => {
    const workbook = buildUsageReportWorkbook({ ...report, errors_top: [] });
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Erros)).toEqual([{ Observação: 'Sem dados no período.' }]);
  });
});
