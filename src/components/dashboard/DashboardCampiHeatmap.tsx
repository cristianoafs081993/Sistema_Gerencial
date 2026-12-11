import { useMemo, useState } from 'react';
import { formatPercentTruncado } from '@/utils/percentFormat';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpDown, ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { isReitoriaUasg } from '@/lib/reitoriaProadScope';
import { formatCurrency } from '@/lib/utils';
import { execucaoPorCampusService, type ExecucaoCampus } from '@/services/execucaoPorCampus';

type HeatmapSortKey = 'nome' | 'percentualEmpenhado' | 'percentualLiquidado';
type SortDirection = 'asc' | 'desc';

const DEFAULT_SORT_DIRECTION: Record<HeatmapSortKey, SortDirection> = {
  nome: 'asc',
  percentualEmpenhado: 'desc',
  percentualLiquidado: 'desc',
};

function compareNullablePercent(a: number | null, b: number | null, direction: SortDirection): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return direction === 'asc' ? a - b : b - a;
}

/**
 * Escala divergente discreta de vermelho (baixa execução) a verde (alta), passando pelo amarelo:
 * tons claros com texto escuro da mesma família, para não competir com os cards do painel.
 */
export const HEATMAP_FAIXAS = [
  { min: 0, label: '< 25%', className: 'bg-red-100 text-red-900' },
  { min: 25, label: '25–50%', className: 'bg-orange-100 text-orange-900' },
  { min: 50, label: '50–75%', className: 'bg-amber-100 text-amber-900' },
  { min: 75, label: '75–90%', className: 'bg-lime-100 text-lime-900' },
  { min: 90, label: '≥ 90%', className: 'bg-emerald-100 text-emerald-900' },
] as const;

export function getHeatmapFaixa(percentual: number) {
  return [...HEATMAP_FAIXAS].reverse().find((faixa) => percentual >= faixa.min) ?? HEATMAP_FAIXAS[0];
}

const formatPercent = (value: number) => formatPercentTruncado(value);

function HeatCell({ value, title, nome }: { value: number | null; title: string; nome: string }) {
  if (value == null) {
    title = `${nome}: sem descentralização importada`;
    return (
      <td className="p-0.5">
        <div title={title} className="flex h-9 items-center justify-center rounded-md bg-muted/60 text-xs text-muted-foreground">
          —
        </div>
      </td>
    );
  }
  const faixa = getHeatmapFaixa(value);
  return (
    <td className="p-0.5">
      <div
        title={title}
        aria-label={title}
        className={`flex h-9 items-center justify-center rounded-md text-xs font-semibold tabular-nums transition-shadow hover:ring-2 hover:ring-foreground/30 ${faixa.className}`}
      >
        {formatPercent(value)}
      </div>
    </td>
  );
}

export const getPainelCampusPath = (campusUasg: string) => `/painel-campus/${campusUasg}`;

export function DashboardCampiHeatmapView({ campi, isLoading, isError, onOpenCampus }: {
  campi: ExecucaoCampus[];
  isLoading?: boolean;
  isError?: boolean;
  /** Quando informado (perfil PROAD), cada linha abre o painel do campus. */
  onOpenCampus?: (campusUasg: string) => void;
}) {
  const [sortConfig, setSortConfig] = useState<{ key: HeatmapSortKey; direction: SortDirection }>({
    key: 'percentualEmpenhado',
    direction: 'desc',
  });

  const handleSort = (key: HeatmapSortKey) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: DEFAULT_SORT_DIRECTION[key] },
    );
  };

  const ariaSort = (key: HeatmapSortKey) =>
    sortConfig.key === key ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none';

  const SortIcon = ({ columnKey }: { columnKey: HeatmapSortKey }) => {
    if (sortConfig.key !== columnKey) return <ArrowUpDown aria-hidden className="h-3 w-3 shrink-0 opacity-50" />;
    return sortConfig.direction === 'asc'
      ? <ChevronUp aria-hidden className="h-3 w-3 shrink-0 text-primary" />
      : <ChevronDown aria-hidden className="h-3 w-3 shrink-0 text-primary" />;
  };

  // Campi sem descentralização importada (null) ficam sempre no fim nas colunas percentuais.
  const ordenados = useMemo(() => [...campi].sort((a, b) => {
    if (sortConfig.key === 'nome') {
      const cmp = a.nome.localeCompare(b.nome, 'pt-BR');
      return sortConfig.direction === 'asc' ? cmp : -cmp;
    }
    if (sortConfig.key === 'percentualLiquidado') {
      return compareNullablePercent(a.percentualLiquidado, b.percentualLiquidado, sortConfig.direction)
        || compareNullablePercent(a.percentualEmpenhado, b.percentualEmpenhado, 'desc')
        || a.nome.localeCompare(b.nome, 'pt-BR');
    }
    return compareNullablePercent(a.percentualEmpenhado, b.percentualEmpenhado, sortConfig.direction)
      || compareNullablePercent(a.percentualLiquidado, b.percentualLiquidado, 'desc')
      || a.nome.localeCompare(b.nome, 'pt-BR');
  }), [campi, sortConfig]);

  return (
    <section
      aria-label="Execução por campus"
      data-testid="dashboard-campi-heatmap"
      className="rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="mb-3">
        <p className="text-sm font-semibold">Execução por campus</p>
      </div>

      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Carregando a execução dos campi...</p>
      ) : isError ? (
        <p className="py-6 text-center text-sm text-destructive">Não foi possível carregar a execução dos campi.</p>
      ) : (
        <>
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" aria-sort={ariaSort('nome')} className="pb-1 text-left font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('nome')}
                    className="inline-flex items-center gap-1 rounded-sm py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span>Campus</span>
                    <SortIcon columnKey="nome" />
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('percentualEmpenhado')} className="w-[30%] pb-1 text-center font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('percentualEmpenhado')}
                    className="inline-flex items-center justify-center gap-1 rounded-sm py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span>Empenhado / Descentralizado</span>
                    <SortIcon columnKey="percentualEmpenhado" />
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('percentualLiquidado')} className="w-[30%] pb-1 text-center font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('percentualLiquidado')}
                    className="inline-flex items-center justify-center gap-1 rounded-sm py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span>Liquidado / Descentralizado</span>
                    <SortIcon columnKey="percentualLiquidado" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map((campus) => {
                const podeAbrir = Boolean(onOpenCampus) && !isReitoriaUasg(campus.campusUasg);
                return (
                  <tr
                    key={campus.campusUasg}
                    data-testid={`heatmap-row-${campus.campusUasg}`}
                    onClick={podeAbrir ? () => onOpenCampus?.(campus.campusUasg) : undefined}
                    className={podeAbrir ? 'cursor-pointer [&>th]:hover:text-primary' : undefined}
                  >
                    <th
                      scope="row"
                      className="max-w-0 truncate py-0.5 pr-2 text-left text-xs font-normal text-foreground sm:text-sm"
                    >
                      {podeAbrir ? (
                        <Link
                          to={getPainelCampusPath(campus.campusUasg)}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={`Abrir o painel do campus ${campus.nome}`}
                          className="flex min-h-9 items-center gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="truncate">{campus.nome}</span>
                          <ChevronRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </Link>
                      ) : (
                        campus.nome
                      )}
                    </th>
                    <HeatCell
                      nome={campus.nome}
                      value={campus.percentualEmpenhado}
                      title={`${campus.nome}: empenhado ${formatCurrency(campus.empenhado)} de ${formatCurrency(campus.descentralizado)} descentralizados`}
                    />
                    <HeatCell
                      nome={campus.nome}
                      value={campus.percentualLiquidado}
                      title={`${campus.nome}: liquidado ${formatCurrency(campus.liquidado)} de ${formatCurrency(campus.descentralizado)} descentralizados`}
                    />
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Legenda">
            {HEATMAP_FAIXAS.map((faixa) => (
              <span key={faixa.label} className="inline-flex items-center gap-1">
                <span aria-hidden className={`inline-block h-3 w-3 rounded-sm ${faixa.className.split(' ')[0]}`} />
                {faixa.label}
              </span>
            ))}
          </div>
          {ordenados.some((campus) => campus.percentualEmpenhado == null) ? (
            <p className="mt-2 text-[11px] text-muted-foreground">— campus sem descentralizações importadas no SIAGES.</p>
          ) : null}
        </>
      )}
    </section>
  );
}

export function DashboardCampiHeatmap() {
  const auth = useOptionalAuth();
  const navigate = useNavigate();
  // Mesma regra da rota /painel-campus: escopo PROAD (Reitoria) ou superadministrador.
  const podeAbrirCampus = Boolean(auth && (auth.isSuperAdmin || isReitoriaUasg(auth.userCampus.codigo)));
  const query = useQuery({
    queryKey: ['dashboard-execucao-campi'],
    queryFn: () => execucaoPorCampusService.getAll(),
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <DashboardCampiHeatmapView
      campi={query.data ?? []}
      isLoading={query.isLoading}
      isError={query.isError}
      onOpenCampus={podeAbrirCampus ? (campusUasg) => navigate(getPainelCampusPath(campusUasg)) : undefined}
    />
  );
}
