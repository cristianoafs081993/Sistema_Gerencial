import { useQuery } from '@tanstack/react-query';
import { formatCurrency } from '@/lib/utils';
import { REITORIA_UASG } from '@/lib/suapPlanUnits';
import { execucaoPorCampusService, type ExecucaoCampus } from '@/services/execucaoPorCampus';

/**
 * Escala sequencial de um só matiz (azul da marca), clara para baixa execução e escura para alta.
 * A mesma régua vale para as duas colunas; o texto usa tinta escura nas faixas claras e branca nas escuras.
 */
export const HEATMAP_FAIXAS = [
  { min: 0, label: '< 25%', className: 'bg-brand-50 text-foreground' },
  { min: 25, label: '25–50%', className: 'bg-brand-100 text-foreground' },
  { min: 50, label: '50–70%', className: 'bg-brand-200 text-foreground' },
  { min: 70, label: '70–85%', className: 'bg-brand-300 text-foreground' },
  { min: 85, label: '85–95%', className: 'bg-brand-600 text-white' },
  { min: 95, label: '≥ 95%', className: 'bg-brand-800 text-white' },
] as const;

export function getHeatmapFaixa(percentual: number) {
  return [...HEATMAP_FAIXAS].reverse().find((faixa) => percentual >= faixa.min) ?? HEATMAP_FAIXAS[0];
}

const formatPercent = (value: number) => `${value.toFixed(1).replace('.', ',')}%`;

function HeatCell({ value, title }: { value: number | null; title: string }) {
  if (value == null) {
    return (
      <td className="p-0.5">
        <div title={title} className="flex h-9 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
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
        className={`flex h-9 items-center justify-center rounded-md text-xs font-semibold tabular-nums transition-shadow hover:ring-2 hover:ring-foreground/40 ${faixa.className}`}
      >
        {formatPercent(value)}
      </div>
    </td>
  );
}

export function DashboardCampiHeatmapView({ campi, isLoading, isError }: {
  campi: ExecucaoCampus[];
  isLoading?: boolean;
  isError?: boolean;
}) {
  const ordenados = [...campi].sort((a, b) =>
    (b.percentualEmpenhado ?? -1) - (a.percentualEmpenhado ?? -1) || a.nome.localeCompare(b.nome));

  return (
    <section
      aria-label="Execução por campus"
      data-testid="dashboard-campi-heatmap"
      className="rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="mb-3">
        <p className="text-sm font-semibold">Execução por campus</p>
        <p className="text-xs text-muted-foreground">
          Empenhado sobre o planejado e liquidado sobre o empenhado no exercício, sem folha e sem TED.
        </p>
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
                <th scope="col" className="pb-1 text-left font-medium">Campus</th>
                <th scope="col" className="w-[30%] pb-1 text-center font-medium">% empenhado</th>
                <th scope="col" className="w-[30%] pb-1 text-center font-medium">% liquidado</th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map((campus) => {
                const destaque = campus.campusUasg === REITORIA_UASG;
                return (
                  <tr key={campus.campusUasg} data-testid={`heatmap-row-${campus.campusUasg}`}>
                    <th
                      scope="row"
                      className={`truncate py-0.5 pr-2 text-left text-xs sm:text-sm ${destaque ? 'font-bold text-foreground' : 'font-normal text-foreground'}`}
                    >
                      {campus.nome}
                    </th>
                    <HeatCell
                      value={campus.percentualEmpenhado}
                      title={`${campus.nome}: empenhado ${formatCurrency(campus.empenhado)} de ${formatCurrency(campus.planejado)} planejados`}
                    />
                    <HeatCell
                      value={campus.percentualLiquidado}
                      title={`${campus.nome}: liquidado ${formatCurrency(campus.liquidado)} de ${formatCurrency(campus.empenhado)} empenhados`}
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
        </>
      )}
    </section>
  );
}

export function DashboardCampiHeatmap() {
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
    />
  );
}
