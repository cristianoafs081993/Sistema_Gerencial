import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, FileText, Search, Star } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartPanel } from '@/components/design-system/ChartPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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
import { DashboardContractSpendDetailDialog } from './DashboardContractSpendDetailDialog';
import { formatCompactCurrency } from './utils';

const CRITERION_OPTIONS: Array<{ value: ContractSpendCriterion; label: string }> = [
  { value: 'maiores', label: '5 maiores' },
  { value: 'favoritos', label: 'Favoritos' },
];

const CONTRATOS_LINK: Record<ContractSpendCriterion, string> = {
  maiores: '/contratos',
  favoritos: '/contratos?visao=favorites',
};

const EMPTY_CONTRATOS: ContratoApiRow[] = [];
const EMPTY_FATURAS: ContratoApiFaturaRow[] = [];

const normalizeSearchText = (value?: string | null) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

type SpendTooltipProps = {
  active?: boolean;
  label?: string;
  payload?: Array<{ payload?: ContractSpendMonth }>;
  chart: ContractSpendChart;
};

function SpendTooltip({ active, payload, chart }: SpendTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point || point.total <= 0) return null;

  const monthInvoices = chart.invoicesByMonth[point.monthKey] ?? [];
  const highlightedIds = new Set(chart.series.map((serie) => serie.contratoId));
  const othersInvoicesCount = monthInvoices.filter((invoice) => !highlightedIds.has(invoice.contratoId)).length;

  const rows = [
    ...chart.series.map((serie) => {
      const contractInvoices = monthInvoices.filter((invoice) => invoice.contratoId === serie.contratoId);
      const invoiceHint =
        contractInvoices.length === 1
          ? contractInvoices[0].faturaNome
          : contractInvoices.length > 1
            ? `${contractInvoices[0].faturaNome} +${contractInvoices.length - 1}`
            : '';
      return { key: serie.dataKey, label: serie.shortName, sub: invoiceHint, color: serie.color };
    }),
    {
      key: CONTRACT_SPEND_OTHERS_KEY,
      label: 'Outros',
      sub: othersInvoicesCount > 0 ? `${othersInvoicesCount} ${othersInvoicesCount === 1 ? 'fatura' : 'faturas'}` : '',
      color: CONTRACT_SPEND_OTHERS_COLOR,
    },
  ]
    .map((row) => ({ ...row, value: Number(point[row.key] ?? 0) }))
    .filter((row) => row.value > 0);

  return (
    <div className="min-w-[220px] max-w-[300px] rounded-xl border border-border bg-card/95 px-3 py-2.5 text-foreground shadow-xl backdrop-blur-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{point.name}</p>
      <div className="mt-1.5 space-y-1.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-start justify-between gap-3 text-xs">
            <span className="flex min-w-0 items-start gap-1.5">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} />
              <span className="min-w-0">
                <span className="block truncate font-medium text-text-secondary">{row.label}</span>
                {row.sub ? <span className="block truncate text-[10px] text-muted-foreground">{row.sub}</span> : null}
              </span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(row.value)}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-1.5 text-xs">
        <span className="font-semibold text-muted-foreground">Total do mês</span>
        <span className="font-bold">{formatCurrency(point.total)}</span>
      </div>
      {monthInvoices.length > 0 ? (
        <p className="mt-1 text-[10px] text-muted-foreground">Clique no mês para detalhar as faturas</p>
      ) : null}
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
  onToggleFavorite?: (contrato: ContratoApiRow) => Promise<void> | void;
  isFavoritePending?: boolean;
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
  onToggleFavorite,
  isFavoritePending = false,
  className,
}: ContractSpendViewProps) {
  const [criterion, setCriterion] = useState<ContractSpendCriterion>(initialCriterion);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [favoritesDialogOpen, setFavoritesDialogOpen] = useState(false);
  const [favoriteSearch, setFavoriteSearch] = useState('');
  const [dialogOnlyFavorites, setDialogOnlyFavorites] = useState(false);
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [detailMonthKey, setDetailMonthKey] = useState<string | 'all'>('all');

  const chart = useMemo(
    () => buildContractSpendChart(contratos, faturas, { criterion, favoriteIds, period, today }),
    [contratos, faturas, criterion, favoriteIds, period, today],
  );

  const defaultDetailMonth = useMemo(() => {
    const withInvoices = chart.months.filter((month) => (chart.invoicesByMonth[month.monthKey]?.length ?? 0) > 0);
    return withInvoices[withInvoices.length - 1]?.monthKey ?? 'all';
  }, [chart.months, chart.invoicesByMonth]);

  const openDetailForMonth = (monthKey: string | 'all') => {
    setDetailMonthKey(monthKey);
    setDetailDialogOpen(true);
  };

  const handleChartClick = (state: {
    activePayload?: Array<{ payload?: ContractSpendMonth }>;
    activeTooltipIndex?: number;
    activeLabel?: string;
  } | null) => {
    const clickedPoint =
      state?.activePayload?.[0]?.payload ??
      (typeof state?.activeTooltipIndex === 'number' ? chart.months[state.activeTooltipIndex] : undefined) ??
      (state?.activeLabel ? chart.months.find((month) => month.name === state.activeLabel) : undefined);

    if (clickedPoint && clickedPoint.total > 0) {
      openDetailForMonth(clickedPoint.monthKey);
    }
  };

  const contratosById = useMemo(
    () => new Map(contratos.map((contrato) => [contrato.id, contrato])),
    [contratos],
  );

  const dialogContracts = useMemo(() => {
    const query = normalizeSearchText(favoriteSearch);
    return [...contratos]
      .sort(
        (a, b) =>
          (chart.spendByContractId[b.id] ?? 0) - (chart.spendByContractId[a.id] ?? 0) ||
          a.numero.localeCompare(b.numero),
      )
      .filter((contrato) => {
        if (dialogOnlyFavorites && !favoriteIds.has(contrato.id)) return false;
        if (!query) return true;
        const searchable = normalizeSearchText(
          `${contrato.fornecedor_nome ?? ''} ${contrato.numero} ${contrato.objeto ?? ''}`,
        );
        return searchable.includes(query);
      });
  }, [contratos, chart.spendByContractId, favoriteSearch, dialogOnlyFavorites, favoriteIds]);

  const changeCriterion = (next: ContractSpendCriterion) => {
    setCriterion(next);
    setActiveId(null);
  };

  const openFavoritesDialog = () => {
    setFavoriteSearch('');
    setDialogOnlyFavorites(false);
    setFavoritesDialogOpen(true);
  };

  const toggleActive = (id: string) => setActiveId((current) => (current === id ? null : id));
  const year = period.startDate.slice(0, 4);
  const hasData = chart.total > 0;

  const oneOffMessage =
    criterion === 'maiores' && chart.excludedOneOff > 0
      ? `${chart.excludedOneOff} ${chart.excludedOneOff === 1 ? 'gasto pontual maior (ex.: repasse único) ficou' : 'gastos pontuais maiores (ex.: repasses únicos) ficaram'} em Outros para não achatar o gráfico.`
      : null;

  const overflowMessage =
    chart.criterionMatches > chart.series.length && criterion === 'favoritos'
      ? `Mostrando os ${chart.series.length} de maior gasto entre ${chart.criterionMatches} favoritos.`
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
        <div className="flex h-[220px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-6 text-center">
          <p className="text-sm text-muted-foreground">Nenhuma fatura de contrato emitida no período.</p>
          {onToggleFavorite && contratos.length > 0 ? (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={openFavoritesDialog}>
              <Star className="h-3.5 w-3.5 text-warning" aria-hidden />
              Favoritar contratos
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              aria-label="Critério dos contratos em destaque"
              options={CRITERION_OPTIONS}
              value={criterion}
              onChange={changeCriterion}
              className="flex w-full [&>button]:flex-1 [&>button]:justify-center sm:inline-flex sm:w-auto"
            />
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Detalhar faturas"
                onClick={() => openDetailForMonth(defaultDetailMonth)}
                className="h-8 min-w-0 gap-1.5 text-xs font-semibold"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                <span className="sm:hidden">Faturas</span>
                <span className="hidden sm:inline">Detalhar faturas</span>
              </Button>
              {onToggleFavorite ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={favoriteIds.size > 0 ? `Favoritar contratos (${favoriteIds.size} favoritos)` : 'Favoritar contratos'}
                  onClick={openFavoritesDialog}
                  className="h-8 min-w-0 gap-1.5 text-xs font-semibold"
                >
                  <Star className={cn('h-3.5 w-3.5 shrink-0 text-warning', favoriteIds.size > 0 && 'fill-current')} aria-hidden />
                  <span className="sm:hidden">Favoritar</span>
                  <span className="hidden sm:inline">Favoritar contratos</span>
                  {favoriteIds.size > 0 ? (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-foreground">
                      {favoriteIds.size}
                    </span>
                  ) : null}
                </Button>
              ) : null}
            </div>
          </div>

          <div className="h-[220px] cursor-pointer sm:h-[260px]" data-testid="contract-spend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart.months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} onClick={handleChartClick}>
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

          {criterion === 'favoritos' && chart.series.length === 0 ? (
            onToggleFavorite ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                <span>Nenhum contrato favorito com gasto no período.</span>
                <button
                  type="button"
                  onClick={openFavoritesDialog}
                  className="font-semibold text-primary hover:underline"
                >
                  Escolher favoritos
                </button>
              </div>
            ) : (
              <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                Nenhum contrato favorito com gasto no período. Marque a estrela na tela de Contratos para acompanhar aqui.
              </p>
            )
          ) : null}

          <ul className="divide-y divide-border rounded-xl border border-border" aria-label="Legenda do gráfico">
            {chart.series.map((serie) => {
              const active = activeId === serie.contratoId;
              const contratoRow = contratosById.get(serie.contratoId);
              const isFav = favoriteIds.has(serie.contratoId);
              return (
                <li key={serie.contratoId} className="flex items-center">
                  <button
                    type="button"
                    aria-pressed={active}
                    title={serie.label}
                    onClick={() => toggleActive(serie.contratoId)}
                    className={cn(
                      'flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left transition-colors',
                      active ? 'bg-muted' : 'hover:bg-muted/50',
                      activeId && !active && 'opacity-50',
                    )}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: serie.color }} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-xs font-semibold text-foreground">{serie.shortName}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{serie.numero}</span>
                    </span>
                    {!onToggleFavorite && criterion === 'favoritos' ? (
                      <Star className="h-3 w-3 shrink-0 fill-current text-warning" aria-label="Favorito" />
                    ) : null}
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {formatCompactCurrency(serie.total)}
                    </span>
                  </button>
                  {onToggleFavorite && contratoRow ? (
                    <button
                      type="button"
                      aria-pressed={isFav}
                      aria-label={isFav ? `Remover contrato ${serie.numero} dos favoritos` : `Favoritar contrato ${serie.numero}`}
                      title={isFav ? 'Remover dos favoritos' : 'Favoritar contrato'}
                      disabled={isFavoritePending}
                      onClick={() => void onToggleFavorite(contratoRow)}
                      className={cn(
                        'mr-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-warning/10 disabled:opacity-50',
                        isFav ? 'text-warning hover:text-warning/80' : 'text-muted-foreground hover:text-warning',
                      )}
                    >
                      <Star className={cn('h-3.5 w-3.5', isFav && 'fill-current')} aria-hidden />
                    </button>
                  ) : null}
                </li>
              );
            })}
            {chart.others.count > 0 ? (
              <li>
                <Link
                  to={CONTRATOS_LINK[criterion]}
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

      {onToggleFavorite ? (
        <Dialog open={favoritesDialogOpen} onOpenChange={setFavoritesDialogOpen}>
          <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden">
            <DialogHeader className="min-w-0 pr-6">
              <DialogTitle>Favoritar contratos</DialogTitle>
              <DialogDescription>
                Escolha quais contratos acompanhar na aba Favoritos. O gráfico destaca os 5 favoritos de maior gasto no período.
              </DialogDescription>
            </DialogHeader>
            <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={favoriteSearch}
                  onChange={(event) => setFavoriteSearch(event.target.value)}
                  placeholder="Buscar por fornecedor, número ou objeto..."
                  className="pl-9"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={!dialogOnlyFavorites ? 'secondary' : 'ghost'}
                  className="h-7 text-xs"
                  onClick={() => setDialogOnlyFavorites(false)}
                >
                  Todos ({contratos.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={dialogOnlyFavorites ? 'secondary' : 'ghost'}
                  className="h-7 text-xs"
                  onClick={() => setDialogOnlyFavorites(true)}
                >
                  Favoritos ({favoriteIds.size})
                </Button>
              </div>
              <div className="min-w-0 flex-1 divide-y divide-border overflow-y-auto overflow-x-hidden rounded-xl border border-border">
                {dialogContracts.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum contrato encontrado.</p>
                ) : (
                  dialogContracts.map((contrato) => {
                    const isFav = favoriteIds.has(contrato.id);
                    const fornecedor = contrato.fornecedor_nome?.trim() || contrato.objeto?.trim() || 'Fornecedor não informado';
                    const spend = chart.spendByContractId[contrato.id] ?? 0;
                    const showObjeto = contrato.objeto?.trim() && contrato.objeto.trim() !== fornecedor;
                    return (
                      <button
                        key={contrato.id}
                        type="button"
                        aria-pressed={isFav}
                        aria-label={isFav ? `Remover contrato ${contrato.numero} dos favoritos` : `Favoritar contrato ${contrato.numero}`}
                        disabled={isFavoritePending}
                        onClick={() => void onToggleFavorite(contrato)}
                        className="flex w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60 disabled:opacity-50"
                      >
                        <Star
                          className={cn(
                            'h-4 w-4 shrink-0 transition-colors',
                            isFav ? 'fill-current text-warning' : 'text-muted-foreground',
                          )}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 overflow-hidden">
                          <span className="block truncate text-xs font-semibold text-foreground">{fornecedor}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            <span className="font-mono">{contrato.numero}</span>
                            {showObjeto ? ` · ${contrato.objeto!.trim()}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                          {spend > 0 ? formatCompactCurrency(spend) : 'Sem faturas'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      <DashboardContractSpendDetailDialog
        open={detailDialogOpen}
        onOpenChange={setDetailDialogOpen}
        chart={chart}
        year={year}
        selectedMonthKey={detailMonthKey}
        onSelectMonthKey={setDetailMonthKey}
      />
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
  const { favoriteIdsByType, toggleFavorite, isPending: isFavoritePending, canManageFavorites } = useUserFavorites();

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

  const localContratosByNumero = useMemo(() => {
    const map = new Map<string, typeof contratosLocais>();
    for (const contrato of contratosLocais) {
      const key = normalizeContratoNumero(contrato.numero);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(contrato);
      map.set(key, list);
    }
    return map;
  }, [contratosLocais]);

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

  const handleToggleFavorite = async (contrato: ContratoApiRow) => {
    const localMatches = localContratosByNumero.get(normalizeContratoNumero(contrato.numero)) ?? [];
    const activeTargets: Array<{ type: 'contrato' | 'contrato_api'; id: string }> = [];

    if (favoriteIdsByType.contrato_api.has(contrato.id)) {
      activeTargets.push({ type: 'contrato_api', id: contrato.id });
    }
    for (const local of localMatches) {
      if (favoriteIdsByType.contrato.has(local.id)) {
        activeTargets.push({ type: 'contrato', id: local.id });
      }
    }

    if (activeTargets.length > 0) {
      for (const target of activeTargets) {
        await toggleFavorite(target.type, target.id);
      }
      return;
    }

    if (localMatches.length > 0) {
      await toggleFavorite('contrato', localMatches[0].id);
      return;
    }

    await toggleFavorite('contrato_api', contrato.id);
  };

  return (
    <ContractSpendView
      className={className}
      contratos={contratosApi}
      faturas={faturas}
      favoriteIds={favoriteIds}
      period={period}
      loading={loadingContratos || (contratoIds.length > 0 && loadingFaturas)}
      onToggleFavorite={canManageFavorites ? handleToggleFavorite : undefined}
      isFavoritePending={isFavoritePending}
    />
  );
}
