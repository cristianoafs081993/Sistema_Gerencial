import * as XLSX from 'xlsx';

import { appScreens } from '@/lib/appScreens';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import { supabase } from '@/lib/supabase';

// Contrato de public.get_usage_report (migration 20261130120000_usage_observability.sql).
export type UsageReport = {
  period: { from: string; to: string };
  generated_at: string;
  summary: {
    registered_users: number;
    active_users: number;
    new_users: number;
    returning_users: number;
    sessions: number;
    active_seconds: number;
    avg_session_active_seconds: number;
    logins: number;
    screen_visits: number;
    feature_uses: number;
    extension_uses: number;
    extension_users: number;
    errors: number;
    saved_minutes: number;
    automation_runs: number;
  };
  by_campus: Array<{
    campus_uasg: string;
    registered_users: number;
    active_users: number;
    sessions: number;
    active_seconds: number;
    screen_visits: number;
    extension_uses: number;
    errors: number;
    saved_minutes: number;
  }>;
  daily: Array<{ day: string; active_users: number; active_seconds: number }>;
  weekly_by_campus: Array<{ week_start: string; campus_uasg: string; active_users: number }>;
  by_screen: Array<{ screen_id: string; users: number; visits: number; active_seconds: number }>;
  by_feature: Array<{
    source: 'web' | 'extension';
    kind: string;
    name: string;
    users: number;
    uses: number;
    failures: number;
    avg_duration_ms: number;
    max_duration_ms: number;
  }>;
  extension_by_context: Array<{ context: string; kind: string; users: number; uses: number }>;
  errors_top: Array<{ kind: string; screen_id: string; message: string; occurrences: number; users: number; last_at: string }>;
  by_user: Array<{
    user_id: string;
    email: string | null;
    campus_uasg: string | null;
    sessions: number;
    active_seconds: number;
    active_days: number;
    active_weeks: number;
    screens_used: number;
    extension_uses: number;
    first_seen_at: string | null;
    last_active_day: string | null;
    first_feature_at: string | null;
    logins: number;
    saved_minutes: number;
  }>;
  devices: Array<{ device_type: string; browser: string; sessions: number }>;
  hourly: Array<{ hour: number; sessions: number }>;
};

export async function fetchUsageReport(from: string, to: string): Promise<UsageReport> {
  const { data, error } = await supabase.rpc('get_usage_report', { p_from: from, p_to: to });
  if (error) throw new Error(error.message || 'Falha ao carregar o relatório de uso.');
  return data as UsageReport;
}

// ── Rótulos ──────────────────────────────────────────────────────────────────

export function campusLabel(uasg: string | null | undefined) {
  if (!uasg) return 'Sem campus';
  return getIfrnCampus(uasg)?.nome ?? uasg;
}

export function screenLabel(screenId: string) {
  return appScreens.find((screen) => screen.id === screenId)?.name ?? screenId;
}

export const FEATURE_KIND_LABELS: Record<string, string> = {
  edge_function: 'Função do servidor',
  rpc: 'Consulta (RPC)',
  export: 'Exportação',
  page_load: 'Carregamento da página',
  palette_open: 'Paleta aberta (Ctrl+K)',
  palette_command: 'Comando/atalho da paleta',
  text_snippet: 'Atalho de texto',
  keyboard_command: 'Tecla de atalho',
};

export const EXTENSION_CONTEXT_LABELS: Record<string, string> = {
  suap: 'SUAP',
  siafi: 'SIAFI',
  comprasnet: 'Comprasnet',
  siages: 'SIAGES',
  google: 'Google',
  outro: 'Outros sites',
};

export const ERROR_KIND_LABELS: Record<string, string> = {
  js_error: 'Erro de tela',
  unhandled_rejection: 'Erro não tratado',
  request_failure: 'Falha de chamada',
};

export function featureKindLabel(kind: string) {
  return FEATURE_KIND_LABELS[kind] ?? kind;
}

// ── Formatação ───────────────────────────────────────────────────────────────

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${total} s`;
}

export function toHours(seconds: number) {
  return Math.round(((Number(seconds) || 0) / 3600) * 10) / 10;
}

export function percent(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

function formatDate(value: string | null | undefined) {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : value;
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '';
  return new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
}

/** Dias entre o primeiro acesso e o primeiro uso de um recurso (função, exportação ou comando). */
export function daysToFirstFeature(firstSeenAt: string | null, firstFeatureAt: string | null) {
  if (!firstSeenAt || !firstFeatureAt) return null;
  const diff = Date.parse(firstFeatureAt) - Date.parse(firstSeenAt);
  if (!Number.isFinite(diff)) return null;
  return Math.max(0, Math.round((diff / 86_400_000) * 10) / 10);
}

// ── Exportação para o relatório final ───────────────────────────────────────

export function buildUsageReportWorkbook(report: UsageReport) {
  const s = report.summary;
  const workbook = XLSX.utils.book_new();
  const add = (name: string, rows: Array<Record<string, unknown>>) => {
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Observação: 'Sem dados no período.' }]);
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  };

  add('Resumo', [
    { Indicador: 'Período', Valor: `${formatDate(report.period.from)} a ${formatDate(report.period.to)}` },
    { Indicador: 'Gerado em', Valor: formatDateTime(report.generated_at) },
    { Indicador: 'Usuários cadastrados', Valor: s.registered_users },
    { Indicador: 'Usuários ativos no período', Valor: s.active_users },
    { Indicador: 'Taxa de adoção (%)', Valor: percent(s.active_users, s.registered_users) },
    { Indicador: 'Usuários novos (cadastrados no período)', Valor: s.new_users },
    { Indicador: 'Usuários que voltaram em 2+ semanas', Valor: s.returning_users },
    { Indicador: 'Logins', Valor: s.logins },
    { Indicador: 'Sessões de uso', Valor: s.sessions },
    { Indicador: 'Horas de uso ativo', Valor: toHours(s.active_seconds) },
    { Indicador: 'Tempo ativo médio por sessão (min)', Valor: Math.round((s.avg_session_active_seconds / 60) * 10) / 10 },
    { Indicador: 'Visitas a telas', Valor: s.screen_visits },
    { Indicador: 'Usos de funções e exportações do site', Valor: s.feature_uses },
    { Indicador: 'Usos da extensão (paleta, atalhos, teclas)', Valor: s.extension_uses },
    { Indicador: 'Usuários da extensão', Valor: s.extension_users },
    { Indicador: 'Erros registrados', Valor: s.errors },
    { Indicador: 'Horas economizadas por automação', Valor: Math.round((Number(s.saved_minutes) / 60) * 10) / 10 },
    { Indicador: 'Execuções de automação registradas', Valor: s.automation_runs },
  ]);

  add('Por campus', report.by_campus.map((row) => ({
    Campus: campusLabel(row.campus_uasg),
    UASG: row.campus_uasg,
    'Usuários cadastrados': row.registered_users,
    'Usuários ativos': row.active_users,
    'Adoção (%)': percent(row.active_users, row.registered_users),
    Sessões: row.sessions,
    'Horas ativas': toHours(row.active_seconds),
    'Visitas a telas': row.screen_visits,
    'Usos da extensão': row.extension_uses,
    Erros: row.errors,
    'Horas economizadas': Math.round((Number(row.saved_minutes) / 60) * 10) / 10,
  })));

  add('Por módulo', report.by_screen.map((row) => ({
    Tela: screenLabel(row.screen_id),
    Identificador: row.screen_id,
    Usuários: row.users,
    Visitas: row.visits,
    'Horas ativas': toHours(row.active_seconds),
  })));

  add('Por usuário', report.by_user.map((row) => ({
    Usuário: row.email ?? row.user_id,
    Campus: campusLabel(row.campus_uasg),
    Logins: row.logins,
    Sessões: row.sessions,
    'Horas ativas': toHours(row.active_seconds),
    'Dias ativos': row.active_days,
    'Semanas ativas': row.active_weeks,
    'Telas usadas': row.screens_used,
    'Usos da extensão': row.extension_uses,
    'Primeiro acesso': formatDateTime(row.first_seen_at),
    'Último dia ativo': formatDate(row.last_active_day),
    'Dias até o primeiro uso de recurso': daysToFirstFeature(row.first_seen_at, row.first_feature_at) ?? '',
    'Horas economizadas': Math.round((Number(row.saved_minutes) / 60) * 10) / 10,
  })));

  add('Extensão', report.by_feature.filter((row) => row.source === 'extension').map((row) => ({
    Tipo: featureKindLabel(row.kind),
    'Comando/atalho': row.name,
    Usuários: row.users,
    Usos: row.uses,
  })));

  add('Extensão por sistema', report.extension_by_context.map((row) => ({
    Sistema: EXTENSION_CONTEXT_LABELS[row.context] ?? row.context,
    Tipo: featureKindLabel(row.kind),
    Usuários: row.users,
    Usos: row.uses,
  })));

  add('Funções e exportações', report.by_feature.filter((row) => row.source === 'web').map((row) => ({
    Tipo: featureKindLabel(row.kind),
    Nome: row.name,
    Usuários: row.users,
    Usos: row.uses,
    Falhas: row.failures,
    'Taxa de falha (%)': percent(row.failures, row.uses),
    'Duração média (s)': Math.round(Number(row.avg_duration_ms) / 100) / 10,
    'Duração máxima (s)': Math.round(Number(row.max_duration_ms) / 100) / 10,
  })));

  add('Erros', report.errors_top.map((row) => ({
    Tipo: ERROR_KIND_LABELS[row.kind] ?? row.kind,
    Tela: row.screen_id ? screenLabel(row.screen_id) : '',
    Mensagem: row.message,
    Ocorrências: row.occurrences,
    Usuários: row.users,
    'Última vez': formatDateTime(row.last_at),
  })));

  add('Uso diário', report.daily.map((row) => ({
    Dia: formatDate(row.day),
    'Usuários ativos': row.active_users,
    'Horas ativas': toHours(row.active_seconds),
  })));

  add('Ativos por semana', report.weekly_by_campus.map((row) => ({
    'Semana (início)': formatDate(row.week_start),
    Campus: campusLabel(row.campus_uasg),
    'Usuários ativos': row.active_users,
  })));

  add('Dispositivos e horários', [
    ...report.devices.map((row) => ({ Dimensão: 'Dispositivo', Valor: `${row.device_type} / ${row.browser}`, Sessões: row.sessions })),
    ...report.hourly.map((row) => ({ Dimensão: 'Hora de início', Valor: `${String(row.hour).padStart(2, '0')}h`, Sessões: row.sessions })),
  ]);

  return workbook;
}

export function exportUsageReport(report: UsageReport) {
  const workbook = buildUsageReportWorkbook(report);
  XLSX.writeFile(workbook, `relatorio-uso-siages-${report.period.from}-a-${report.period.to}.xlsx`);
}
