import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Clock3, Download, Keyboard, RefreshCw, Timer, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';

import { HeaderActions } from '@/components/HeaderParts';
import { StatCard } from '@/components/StatCard';
import { ChartPanel } from '@/components/design-system/ChartPanel';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { LoadingState } from '@/components/design-system/LoadingState';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import {
  campusLabel,
  daysToFirstFeature,
  ERROR_KIND_LABELS,
  EXTENSION_CONTEXT_LABELS,
  exportUsageReport,
  featureKindLabel,
  fetchUsageReport,
  formatDuration,
  percent,
  screenLabel,
  toHours,
  type UsageReport,
} from '@/services/usageReportService';

/** Início da coleta (migration 20261130120000): antes disso só existem os logins da trilha de auditoria. */
const COLLECTION_START = '2026-11-30';
const SERIES_COLOR = '#2f9e41';

function isoDay(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return isoDay(date);
}

const PRESETS = [
  { label: '7 dias', days: 6 },
  { label: '30 dias', days: 29 },
  { label: '90 dias', days: 89 },
];

function shortDate(value: string) {
  const [, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}`;
}

const numberFormat = new Intl.NumberFormat('pt-BR');

export default function UsoSistema() {
  const { isSuperAdmin } = useAuth();
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(isoDay(new Date()));
  const [report, setReport] = useState<UsageReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSuperAdmin) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      setReport(await fetchUsageReport(from, to));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Falha ao carregar o relatório de uso.');
    } finally {
      setIsLoading(false);
    }
  }, [from, to, isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const s = report?.summary;
  const dailyData = useMemo(
    () => (report?.daily ?? []).map((row) => ({ dia: shortDate(row.day), usuarios: row.active_users, horas: toHours(row.active_seconds) })),
    [report],
  );
  const campusData = useMemo(
    () =>
      (report?.by_campus ?? [])
        .filter((row) => row.active_users > 0)
        .map((row) => ({ campus: campusLabel(row.campus_uasg), usuarios: row.active_users })),
    [report],
  );
  const extensionFeatures = useMemo(() => (report?.by_feature ?? []).filter((row) => row.source === 'extension').slice(0, 20), [report]);
  const webFeatures = useMemo(
    () => (report?.by_feature ?? []).filter((row) => row.source === 'web' && row.kind !== 'page_load').slice(0, 20),
    [report],
  );
  const pageLoad = useMemo(() => (report?.by_feature ?? []).find((row) => row.kind === 'page_load'), [report]);

  const handleExport = () => {
    if (!report) return;
    try {
      exportUsageReport(report);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao exportar o relatório.');
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500">
        Acesso restrito ao superadministrador.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <HeaderActions>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={isLoading}>
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
        <Button type="button" size="sm" onClick={handleExport} disabled={!report || isLoading}>
          <Download className="h-4 w-4" />
          Exportar relatório (XLSX)
        </Button>
      </HeaderActions>

      <PageHeader
        title="Uso do Sistema"
        description="Quem usa o SIAGES e a extensão, por quanto tempo, em quais módulos e campi, e onde há erros. O tempo ativo só conta com a aba visível e interação nos últimos 5 minutos."
      />

      <FilterPanel title="Período">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1.5">
            <span className="label-eyebrow block text-[10px]">De</span>
            <Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="label-eyebrow block text-[10px]">Até</span>
            <Input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFrom(daysAgo(preset.days));
                  setTo(isoDay(new Date()));
                }}
              >
                {preset.label}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setFrom(COLLECTION_START);
                setTo(isoDay(new Date()));
              }}
            >
              Desde o início da coleta
            </Button>
          </div>
        </div>
        {from < COLLECTION_START ? (
          <p className="mt-3 text-xs text-text-secondary">
            A coleta de sessões, telas e extensão começou em 30/11/2026. Antes disso só há os logins da trilha de auditoria.
          </p>
        ) : null}
      </FilterPanel>

      {errorMessage ? (
        <SectionPanel className="border-destructive/30 bg-destructive/5">
          <p className="font-ui text-sm font-semibold text-destructive">{errorMessage}</p>
        </SectionPanel>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Usuários ativos"
          value={s ? `${numberFormat.format(s.active_users)} de ${numberFormat.format(s.registered_users)}` : '—'}
          subtitle={s ? `Adoção de ${percent(s.active_users, s.registered_users)}% · ${s.returning_users} voltaram em 2+ semanas` : ''}
          icon={Users}
          stitchColor="vibrant-blue"
          isLoading={isLoading}
        />
        <StatCard
          title="Tempo de uso ativo"
          value={s ? formatDuration(s.active_seconds) : '—'}
          subtitle={s ? `${numberFormat.format(s.sessions)} sessões · média de ${formatDuration(s.avg_session_active_seconds)}` : ''}
          icon={Timer}
          stitchColor="emerald-green"
          isLoading={isLoading}
        />
        <StatCard
          title="Uso da extensão"
          value={s ? numberFormat.format(s.extension_uses) : '—'}
          subtitle={s ? `${s.extension_users} usuário(s) · paleta, atalhos e teclas` : ''}
          icon={Keyboard}
          stitchColor="purple"
          isLoading={isLoading}
        />
        <StatCard
          title="Tempo economizado"
          value={s ? `${Math.round((Number(s.saved_minutes) / 60) * 10) / 10} h` : '—'}
          subtitle={s ? `${numberFormat.format(s.automation_runs)} execuções de automação` : ''}
          icon={Clock3}
          stitchColor="amber"
          isLoading={isLoading}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Logins" value={s ? numberFormat.format(s.logins) : '—'} subtitle="Um por entrada, sem contar recargas" icon={Activity} isLoading={isLoading} />
        <StatCard title="Visitas a telas" value={s ? numberFormat.format(s.screen_visits) : '—'} subtitle={`${report?.by_screen.length ?? 0} telas usadas`} icon={Activity} isLoading={isLoading} />
        <StatCard title="Funções e exportações" value={s ? numberFormat.format(s.feature_uses) : '—'} subtitle={pageLoad ? `Carregamento médio: ${(Number(pageLoad.avg_duration_ms) / 1000).toFixed(1)} s` : 'Chamadas ao servidor e downloads'} icon={Activity} isLoading={isLoading} />
        <StatCard title="Erros" value={s ? numberFormat.format(s.errors) : '—'} subtitle="Erros de tela e falhas de chamada" icon={AlertTriangle} stitchColor={s && s.errors > 0 ? 'red-500' : undefined} isLoading={isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartPanel title="Usuários ativos por dia" description="Quem abriu o site, usou uma tela ou a extensão no dia." loading={isLoading} heightClassName="h-[300px]">
          <div className="h-[300px]">
            {dailyData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="dia" tick={{ fontSize: 11 }} minTickGap={16} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                  <RechartsTooltip formatter={(value, name) => (name === 'usuarios' ? [value, 'Usuários ativos'] : [value, name])} />
                  <Line type="monotone" dataKey="usuarios" name="usuarios" stroke={SERIES_COLOR} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-24 text-center text-sm text-text-secondary">Sem uso registrado no período.</p>
            )}
          </div>
        </ChartPanel>

        <ChartPanel title="Usuários ativos por campus" description="Campus vinculado ao usuário no momento do uso." loading={isLoading} heightClassName="h-[300px]">
          <div className="h-[300px]">
            {campusData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={campusData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="campus" width={150} tick={{ fontSize: 11 }} />
                  <RechartsTooltip formatter={(value) => [value, 'Usuários ativos']} />
                  <Bar dataKey="usuarios" fill={SERIES_COLOR} radius={[0, 4, 4, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-24 text-center text-sm text-text-secondary">Sem uso registrado no período.</p>
            )}
          </div>
        </ChartPanel>
      </div>

      {isLoading && !report ? <LoadingState label="Carregando relatório de uso..." /> : null}

      {report ? (
        <>
          <DataTablePanel title="Por campus" description="Cadastrados considera o campus vinculado hoje; sem vínculo conta como Currais Novos.">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campus</TableHead>
                  <TableHead className="text-right">Cadastrados</TableHead>
                  <TableHead className="text-right">Ativos</TableHead>
                  <TableHead className="text-right">Adoção</TableHead>
                  <TableHead className="text-right">Sessões</TableHead>
                  <TableHead className="text-right">Tempo ativo</TableHead>
                  <TableHead className="text-right">Extensão</TableHead>
                  <TableHead className="text-right">Erros</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.by_campus.map((row) => (
                  <TableRow key={row.campus_uasg}>
                    <TableCell className="font-medium">{campusLabel(row.campus_uasg)}</TableCell>
                    <TableCell className="text-right font-mono">{row.registered_users}</TableCell>
                    <TableCell className="text-right font-mono">{row.active_users}</TableCell>
                    <TableCell className="text-right font-mono">{percent(row.active_users, row.registered_users)}%</TableCell>
                    <TableCell className="text-right font-mono">{row.sessions}</TableCell>
                    <TableCell className="text-right font-mono">{formatDuration(row.active_seconds)}</TableCell>
                    <TableCell className="text-right font-mono">{row.extension_uses}</TableCell>
                    <TableCell className="text-right font-mono">{row.errors}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DataTablePanel>

          <div className="grid gap-6 xl:grid-cols-2">
            <DataTablePanel title="Módulos mais usados" description="Telas ordenadas por tempo ativo.">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tela</TableHead>
                    <TableHead className="text-right">Usuários</TableHead>
                    <TableHead className="text-right">Visitas</TableHead>
                    <TableHead className="text-right">Tempo ativo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.by_screen.slice(0, 20).map((row) => (
                    <TableRow key={row.screen_id}>
                      <TableCell className="font-medium">{screenLabel(row.screen_id)}</TableCell>
                      <TableCell className="text-right font-mono">{row.users}</TableCell>
                      <TableCell className="text-right font-mono">{row.visits}</TableCell>
                      <TableCell className="text-right font-mono">{formatDuration(row.active_seconds)}</TableCell>
                    </TableRow>
                  ))}
                  {!report.by_screen.length ? (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-text-secondary">Sem dados no período.</TableCell></TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </DataTablePanel>

            <DataTablePanel
              title="Extensão: comandos e atalhos"
              description={
                report.extension_by_context.length
                  ? `Por sistema: ${Object.entries(
                      report.extension_by_context.reduce<Record<string, number>>((acc, row) => {
                        acc[row.context] = (acc[row.context] ?? 0) + Number(row.uses);
                        return acc;
                      }, {}),
                    )
                      .sort((a, b) => b[1] - a[1])
                      .map(([context, uses]) => `${EXTENSION_CONTEXT_LABELS[context] ?? context} ${uses}`)
                      .join(' · ')}`
                  : 'Paleta (Ctrl+K), comandos escolhidos, atalhos de texto e teclas de atalho.'
              }
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Comando/atalho</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Usuários</TableHead>
                    <TableHead className="text-right">Usos</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {extensionFeatures.map((row) => (
                    <TableRow key={`${row.kind}-${row.name}`}>
                      <TableCell className="font-mono text-xs">{row.name}</TableCell>
                      <TableCell className="text-xs text-text-secondary">{featureKindLabel(row.kind)}</TableCell>
                      <TableCell className="text-right font-mono">{row.users}</TableCell>
                      <TableCell className="text-right font-mono">{row.uses}</TableCell>
                    </TableRow>
                  ))}
                  {!extensionFeatures.length ? (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-text-secondary">Sem uso da extensão no período (exige a versão 1.9.107).</TableCell></TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </DataTablePanel>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <DataTablePanel title="Funções e exportações" description="Chamadas ao servidor feitas pelas telas e downloads de arquivos.">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead className="text-right">Usos</TableHead>
                    <TableHead className="text-right">Falhas</TableHead>
                    <TableHead className="text-right">Média</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {webFeatures.map((row) => (
                    <TableRow key={`${row.kind}-${row.name}`}>
                      <TableCell>
                        <p className="font-mono text-xs">{row.name}</p>
                        <p className="text-[11px] text-text-secondary">{featureKindLabel(row.kind)} · {row.users} usuário(s)</p>
                      </TableCell>
                      <TableCell className="text-right font-mono">{row.uses}</TableCell>
                      <TableCell className="text-right">
                        {row.failures > 0 ? (
                          <Badge variant="destructive" className="text-xs">{row.failures} ({percent(row.failures, row.uses)}%)</Badge>
                        ) : (
                          <span className="font-mono">0</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {row.kind === 'export' ? '—' : `${(Number(row.avg_duration_ms) / 1000).toFixed(1)} s`}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!webFeatures.length ? (
                    <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-text-secondary">Sem dados no período.</TableCell></TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </DataTablePanel>

            <DataTablePanel title="Erros mais frequentes" description="Guardados por 90 dias.">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Erro</TableHead>
                    <TableHead className="text-right">Vezes</TableHead>
                    <TableHead className="text-right">Usuários</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.errors_top.slice(0, 20).map((row) => (
                    <TableRow key={`${row.kind}-${row.screen_id}-${row.message}`}>
                      <TableCell>
                        <p className="break-all text-xs">{row.message}</p>
                        <p className="text-[11px] text-text-secondary">
                          {ERROR_KIND_LABELS[row.kind] ?? row.kind}
                          {row.screen_id ? ` · ${screenLabel(row.screen_id)}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-mono">{row.occurrences}</TableCell>
                      <TableCell className="text-right font-mono">{row.users}</TableCell>
                    </TableRow>
                  ))}
                  {!report.errors_top.length ? (
                    <TableRow><TableCell colSpan={3} className="py-8 text-center text-sm text-text-secondary">Nenhum erro no período.</TableCell></TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </DataTablePanel>
          </div>

          <DataTablePanel title="Usuários" description="Ordenados por tempo ativo. A exportação traz a lista completa.">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Usuário</TableHead>
                  <TableHead>Campus</TableHead>
                  <TableHead className="text-right">Logins</TableHead>
                  <TableHead className="text-right">Sessões</TableHead>
                  <TableHead className="text-right">Tempo ativo</TableHead>
                  <TableHead className="text-right">Dias ativos</TableHead>
                  <TableHead className="text-right">Extensão</TableHead>
                  <TableHead className="text-right">Até 1º uso</TableHead>
                  <TableHead>Último dia</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.by_user.slice(0, 100).map((row) => {
                  const days = daysToFirstFeature(row.first_seen_at, row.first_feature_at);
                  return (
                    <TableRow key={row.user_id}>
                      <TableCell className="text-sm font-medium">{row.email ?? row.user_id}</TableCell>
                      <TableCell className="text-xs">{campusLabel(row.campus_uasg)}</TableCell>
                      <TableCell className="text-right font-mono">{row.logins}</TableCell>
                      <TableCell className="text-right font-mono">{row.sessions}</TableCell>
                      <TableCell className="text-right font-mono">{formatDuration(row.active_seconds)}</TableCell>
                      <TableCell className="text-right font-mono">{row.active_days}</TableCell>
                      <TableCell className="text-right font-mono">{row.extension_uses}</TableCell>
                      <TableCell className="text-right font-mono">{days === null ? '—' : `${days} d`}</TableCell>
                      <TableCell className="text-xs">{row.last_active_day ? shortDate(row.last_active_day) : '—'}</TableCell>
                    </TableRow>
                  );
                })}
                {!report.by_user.length ? (
                  <TableRow><TableCell colSpan={9} className="py-8 text-center text-sm text-text-secondary">Sem uso registrado no período.</TableCell></TableRow>
                ) : null}
              </TableBody>
            </Table>
          </DataTablePanel>
        </>
      ) : null}
    </div>
  );
}
