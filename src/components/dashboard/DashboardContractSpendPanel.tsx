import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, Star } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartPanel } from '@/components/design-system/ChartPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { useData } from '@/contexts/DataContext';
import { cn, formatCurrency } from '@/lib/utils';
import { contratosApiService, type ContratoApiFaturaRow, type ContratoApiRow } from '@/services/contratosApi';
import { useUserFavorites } from '@/services/userFavorites';
import { normalizeContratoNumero } from '@/utils/contratosSync';
import {
  CONTRACT_SPEND_OTHERS_COLOR,
  CONTRACT_SPEND_OTHERS_KEY,
  buildContractSpendChart,
  type ContractSpendChart,
  type ContractSpendCriterion,
  type ContractSpendMonth,
} from '@/utils/contractSpendChart';
import { formatCompactCurrency } from './utils';

const CRITERION_OPTIONS: Array<{ value: ContractSpendCriterion; label: string }> = [
  { value: 'maiores', label: '5 maiores' },
  { value: 'favoritos', label: 'Favoritos' },
  { value: 'pendentes', label: 'Pendentes' },
];

const CONTRATOS_LINK: Record<ContractSpendCriterion, string> = {
  maiores: '/contratos',
  favoritos: '/contratos?visao=favorites',
  pendentes: '/contratos?visao=pending',
};

const EMPTY_CONTRATOS: ContratoApiRow[] = [];
const EMPTY_FATURAS: ContratoApiFaturaRow[] = [];

type SpendTooltipProps = {
  active?: boolean;
  label?: string;
  payload?: Array<{ payload?: ContractSpendMonth }>;
  chart: ContractSpendChart;
};

function SpendTooltip({ active, payload, chart }: SpendTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point || point.total <= 0) return null;

  const rows = [
    ...chart.series.map((serie) => ({ key: serie.dataKey, label: serie.shortName, sub: serie.numero, color: serie.color })),
    { key: CONTRACT_SPEND_OTHERS_KEY, label: 'Outros', sub: '', color: CONTRACT_SPEND_OTHERS_COLOR },
  ]
    .map((row) => ({ ...row, value: Number(point[row.key] ?? 0) }))
    .filter((row) => row.value > 0);

  return (
    <div className="min-w-[200px] max-w-[260px] rounded-xl border border-border bg-card/95 px-3 py-2.5 text-foreground shadow-xl backdrop-blur-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{point.name}</p>
      <div className="mt-1.5 space-y-1">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
              <span className="truncate font-medium text-text-secondary">{row.label}</span>
            </span>
            <span className="shrink-0 font-semibold">{formatCurrency(row.value)}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-1.5 text-xs">
        <span className="font-semibold text-muted-foreground">Total do mês</span>
        <span className="font-bold">{formatCurrency(point.total)}</span>
      </div>
    </div>
  );
}

type ContractSpendViewProps = {
  contratos: ContratoApiRow[];
  faturas: ContratoApiFaturaRow[];
  favoriteIds: ReadonlySet<string>;
  period: { startDate: string; endDate: string };
  loading?: boolean;
  today?: Date;
  initialCriterion?: ContractSpendCriterion;
  className?: string;
};

/** Parte visual, sem busca de dados: usada pelo dashboard e pelos testes. */
export function ContractSpendView({
  contratos,
  faturas,
  favoriteIds,
  period,
  loading = false,
  today,
  initialCriterion = 'maiores',
  className,
}: ContractSpendViewProps) {
  const [criterion, setCriterion] = useState<ContractSpendCriterion>(initialCriterion);
  const [activeId, setActiveId] = useState<string | null>(null);

  const chart = useMemo(
    () => buildContractSpendChart(contratos, faturas, { criterion, favoriteIds, period, today }),
    [contratos, faturas, criterion, favoriteIds, period, today],
  );

  const changeCriterion = (next: ContractSpendCriterion) => {
    setCriterion(next);
    setActiveId(null);
  };

  const toggleActive = (id: string) => setActiveId((current) => (current === id ? null : id));
  const year = period.startDate.slice(0, 4);
  const hasData = chart.total > 0;

  const emptyCriterionMessage =
    criterion === 'favoritos' && chart.series.length === 0
      ? 'Nenhum contrato favorito com gasto no período. Marque a estrela na tela de Contratos para acompanhar aqui.'
      : criterion === 'pendentes' && chart.series.length === 0
        ? 'Nenhum contrato com fatura pendente no período.'
        : null;

  const oneOffMessage =
    criterion === 'maiores' && chart.excludedOneOff > 0
      ? `${chart.excludedOneOff} ${chart.excludedOneOff === 1 ? 'gasto pontual maior (ex.: repasse único) ficou' : 'gastos pontuais maiores (ex.: repasses únicos) ficaram'} em Outros para não achatar o gráfico.`
      : null;

  const overflowMessage =
    chart.criterionMatches > chart.series.length && criterion !== 'maiores'
      ? `Mostrando os ${chart.series.length} de maior gasto entre ${chart.criterionMatches} ${criterion === 'favoritos' ? 'favoritos' : 'contratos com pendência'}.`
      : null;

  return (
    <ChartPanel
      className={cn('h-full', className)}
      title="Gasto mensal por contrato"
      description={hasData ? `Faturas emitidas em ${year} · ${formatCurrency(chart.total)}` : `Faturas emitidas em ${year}`}
      loading={loading}
      heightClassName="h-[320px]"
      actions={
        <Link
          to={CONTRATOS_LINK[criterion]}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
        >
          Ver todos
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      }
    >
      {!hasData ? (
        <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-6 text-center">
          <p className="text-sm text-muted-foreground">Nenhuma fatura de contrato emitida no período.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <SegmentedControl
            aria-label="Critério dos contratos em destaque"
            options={CRITERION_OPTIONS}
            value={criterion}
            onChange={changeCriterion}
            className="flex w-full [&>button]:flex-1 [&>button]:justify-center sm:inline-flex sm:w-auto"
          />

          <div className="h-[220px] sm:h-[260px]" data-testid="contract-spend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart.months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={6}
                  tick={{ fill: 'currentColor', fontSize: 11, fontWeight: 600 }}
                  className="text-muted-foreground"
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tick={{ fill: 'currentColor', fontSize: 11, fontWeight: 600 }}
                  className="text-muted-foreground"
                  tickFormatter={formatCompactCurrency}
                />
                <Tooltip cursor={{ stroke: 'hsl(var(--border))', strokeDasharray: '4 4' }} content={<SpendTooltip chart={chart} />} />
                {chart.series.map((serie) => {
                  const faded = Boolean(activeId && activeId !== serie.contratoId);
                  return (
                    <Line
                      key={serie.dataKey}
                      type="monotone"
                      dataKey={serie.dataKey}
                      name={serie.shortName}
                      stroke={serie.color}
                      strokeOpacity={faded ? 0.15 : 1}
                      strokeWidth={activeId === serie.contratoId ? 3 : 2}
                      dot={faded ? false : { r: 3, fill: serie.color, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                      activeDot={faded ? false : { r: 5, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {emptyCriterionMessage ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{emptyCriterionMessage}</p>
          ) : null}

          <ul className="divide-y divide-border rounded-xl border border-border" aria-label="Legenda do gráfico">
            {chart.series.map((serie) => {
              const active = activeId === serie.contratoId;
              return (
                <li key={serie.contratoId}>
                  <button
                    type="button"
                    aria-pressed={active}
                    title={serie.label}
                    onClick={() => toggleActive(serie.contratoId)}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors',
                      active ? 'bg-muted' : 'hover:bg-muted/50',
                      activeId && !active && 'opacity-50',
                    )}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: serie.color }} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-xs font-semibold text-foreground">{serie.shortName}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{serie.numero}</span>
                    </span>
                    {criterion === 'favoritos' ? (
                      <Star className="h-3 w-3 shrink-0 fill-current text-warning" aria-label="Favorito" />
                    ) : null}
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {formatCompactCurrency(serie.total)}
                    </span>
                  </button>
                </li>
              );
            })}
            {chart.others.count > 0 ? (
              <li>
                <Link
                  to={CONTRATOS_LINK[criterion === 'maiores' ? 'maiores' : criterion]}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/50"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: CONTRACT_SPEND_OTHERS_COLOR }} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-xs font-semibold text-foreground">Outros</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {chart.others.count} {chart.others.count === 1 ? 'contrato' : 'contratos'} · ver na tela de Contratos
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                    {formatCompactCurrency(chart.others.total)}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ) : null}
          </ul>

          {overflowMessage ? <p className="text-[11px] text-muted-foreground">{overflowMessage}</p> : null}
          {oneOffMessage ? <p className="text-[11px] text-muted-foreground">{oneOffMessage}</p> : null}
        </div>
      )}
    </ChartPanel>
  );
}

type DashboardContractSpendPanelProps = {
  campusUasg: string;
  period: { startDate: string; endDate: string };
  className?: string;
};

/** Busca contratos ativos, faturas do período e favoritos do usuário e desenha o painel. */
export function DashboardContractSpendPanel({ campusUasg, period, className }: DashboardContractSpendPanelProps) {
  const { contratos: contratosLocais } = useData();
  const { favoriteIdsByType } = useUserFavorites();

  const { data: contratosApi = EMPTY_CONTRATOS, isLoading: loadingContratos } = useQuery({
    queryKey: ['dashboard-contratos-api-ativos', campusUasg],
    queryFn: async () => {
      try {
        return await contratosApiService.getContratosApi(true, campusUasg);
      } catch {
        return EMPTY_CONTRATOS;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const contratoIds = useMemo(() => contratosApi.map((contrato) => contrato.id), [contratosApi]);

  const { data: faturas = EMPTY_FATURAS, isLoading: loadingFaturas } = useQuery({
    queryKey: ['dashboard-contratos-api-faturas', campusUasg, contratoIds, period.startDate, period.endDate],
    queryFn: async () => {
      try {
        return await contratosApiService.getFaturasApi(
          contratoIds,
          { dataEmissaoInicio: period.startDate, dataEmissaoFim: period.endDate },
          campusUasg,
        );
      } catch {
        return EMPTY_FATURAS;
      }
    },
    enabled: contratoIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  // Favoritos podem estar gravados no contrato da API ou no contrato local (mesmo número).
  const favoriteIds = useMemo(() => {
    const ids = new Set<string>(favoriteIdsByType.contrato_api);
    if (favoriteIdsByType.contrato.size > 0) {
      const favoriteNumeros = new Set(
        contratosLocais
          .filter((contrato) => favoriteIdsByType.contrato.has(contrato.id))
          .map((contrato) => normalizeContratoNumero(contrato.numero)),
      );
      contratosApi.forEach((contrato) => {
        if (favoriteNumeros.has(normalizeContratoNumero(contrato.numero))) ids.add(contrato.id);
      });
    }
    return ids;
  }, [favoriteIdsByType, contratosLocais, contratosApi]);

  return (
    <ContractSpendView
      className={className}
      contratos={contratosApi}
      faturas={faturas}
      favoriteIds={favoriteIds}
      period={period}
      loading={loadingContratos || (contratoIds.length > 0 && loadingFaturas)}
    />
  );
}
