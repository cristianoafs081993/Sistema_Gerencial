import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn, formatCurrency } from '@/lib/utils';
import {
  faltaDescentralizar,
  saldoADescentralizarService,
  type SaldoADescentralizarCampus,
  type SaldoADescentralizarCelula,
  type ValoresPorGrupo,
} from '@/services/saldoADescentralizar';
import { getHeatmapFaixa } from './DashboardCampiHeatmap';

type Grupo = keyof ValoresPorGrupo;

const GRUPOS: { value: Grupo; label: string }[] = [
  { value: 'total', label: 'Total' },
  { value: 'custeio', label: 'Custeio' },
  { value: 'capital', label: 'Capital' },
];

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** "1,2 mi", "350 mil": cabe na célula estreita da matriz no celular. */
export const formatCompacto = (value: number) => compacto.format(Math.round(value)).replace(/\u00a0/g, ' ');

const formatPercent = (value: number) => `${Math.round(value)}%`;

const somar = (celulas: SaldoADescentralizarCelula[], grupo: Grupo) => celulas.reduce(
  (acc, celula) => ({
    planejado: acc.planejado + celula.planejado[grupo],
    descentralizado: acc.descentralizado + Math.min(celula.descentralizado[grupo], celula.planejado[grupo]),
    falta: acc.falta + faltaDescentralizar(celula, grupo),
  }),
  { planejado: 0, descentralizado: 0, falta: 0 },
);

type Resumo = ReturnType<typeof somar>;

function Detalhe({ titulo, resumo, celula, grupo }: {
  titulo: string;
  resumo: Resumo;
  celula?: SaldoADescentralizarCelula;
  grupo: Grupo;
}) {
  const linhas: [string, number][] = [
    ['Planejado', resumo.planejado],
    ['Descentralizado', resumo.descentralizado],
    ['Falta descentralizar', resumo.falta],
  ];
  return (
    <div className="space-y-2 text-xs">
      <p className="text-sm font-semibold">{titulo}</p>
      <dl className="space-y-1">
        {linhas.map(([label, valor]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{formatCurrency(valor)}</dd>
          </div>
        ))}
      </dl>
      {celula && grupo === 'total' && (celula.planejado.custeio > 0 || celula.planejado.capital > 0) ? (
        <dl className="space-y-1 border-t border-border pt-2">
          {(['custeio', 'capital'] as const).filter((g) => celula.planejado[g] > 0 || celula.descentralizado[g] > 0).map((g) => (
            <div key={g} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Falta em {g}</dt>
              <dd className="font-medium tabular-nums">{formatCurrency(faltaDescentralizar(celula, g))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function Celula({ resumo, titulo, celula, grupo, destaque }: {
  resumo: Resumo;
  titulo: string;
  celula?: SaldoADescentralizarCelula;
  grupo: Grupo;
  destaque?: boolean;
}) {
  if (resumo.planejado <= 0) {
    return (
      <td className="p-0.5">
        <div aria-label={`${titulo}: sem planejamento`} className="flex h-9 items-center justify-center text-xs text-muted-foreground/60">·</div>
      </td>
    );
  }
  const percentual = (resumo.descentralizado / resumo.planejado) * 100;
  const completo = resumo.falta < 0.5;
  const faixa = getHeatmapFaixa(percentual);
  return (
    <td className="p-0.5">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${titulo}: falta descentralizar ${formatCurrency(resumo.falta)} de ${formatCurrency(resumo.planejado)} (${formatPercent(percentual)} descentralizado)`}
            className={cn(
              'flex h-9 w-full items-center justify-center rounded-md px-1 text-xs tabular-nums transition-shadow hover:ring-2 hover:ring-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              faixa.className,
              destaque ? 'font-bold' : 'font-semibold',
            )}
          >
            {completo ? '✓' : formatCompacto(resumo.falta)}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3">
          <Detalhe titulo={titulo} resumo={resumo} celula={celula} grupo={grupo} />
        </PopoverContent>
      </Popover>
    </td>
  );
}

export function DashboardSaldoADescentralizarView({ campi, isLoading, isError }: {
  campi: SaldoADescentralizarCampus[];
  isLoading?: boolean;
  isError?: boolean;
}) {
  const [grupo, setGrupo] = useState<Grupo>('total');

  const { linhas, colunas, totalPorPtres, totalGeral } = useMemo(() => {
    const porPtres = new Map<string, SaldoADescentralizarCelula[]>();
    campi.forEach((campus) => campus.celulas.forEach((celula) => {
      porPtres.set(celula.ptres, [...(porPtres.get(celula.ptres) ?? []), celula]);
    }));
    const totalPorPtres = new Map(Array.from(porPtres.entries()).map(([ptres, celulas]) => [ptres, somar(celulas, grupo)]));
    const colunas = Array.from(totalPorPtres.entries())
      .filter(([, resumo]) => resumo.planejado > 0)
      .sort(([a, ra], [b, rb]) => rb.falta - ra.falta || rb.planejado - ra.planejado || a.localeCompare(b))
      .map(([ptres]) => ptres);
    const linhas = campi
      .map((campus) => ({ campus, resumo: somar(campus.celulas, grupo) }))
      .filter(({ resumo }) => resumo.planejado > 0)
      .sort((a, b) => b.resumo.falta - a.resumo.falta || a.campus.nome.localeCompare(b.campus.nome));
    const totalGeral = somar(campi.flatMap((campus) => campus.celulas), grupo);
    return { linhas, colunas, totalPorPtres, totalGeral };
  }, [campi, grupo]);

  const rotuloGrupo = grupo === 'total' ? '' : ` (${grupo})`;
  const algumSemImportacao = linhas.some(({ campus }) => campus.semDescentralizacao);

  return (
    <section
      aria-label="A descentralizar por campus e PTRES"
      data-testid="dashboard-saldo-a-descentralizar"
      className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">A descentralizar por campus e PTRES</p>
          {!isLoading && !isError ? (
            <p className="text-xs tabular-nums text-muted-foreground">
              Falta {formatCurrency(totalGeral.falta)}{rotuloGrupo}
            </p>
          ) : null}
        </div>
        <div role="radiogroup" aria-label="Grupo de despesa" className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5">
          {GRUPOS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={grupo === item.value}
              onClick={() => setGrupo(item.value)}
              className={cn(
                'min-h-8 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                grupo === item.value
                  ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Carregando o planejado e o descentralizado dos campi...</p>
      ) : isError ? (
        <p className="py-6 text-center text-sm text-destructive">Não foi possível carregar o que falta descentralizar.</p>
      ) : linhas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum planejamento{rotuloGrupo} nos campi.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="sticky left-0 z-10 bg-card pb-1 pr-2 text-left font-medium">Campus</th>
                  {colunas.map((ptres) => (
                    <th key={ptres} scope="col" className="min-w-[64px] pb-1 text-center font-medium tabular-nums">{ptres}</th>
                  ))}
                  <th scope="col" className="min-w-[72px] pb-1 text-center font-semibold text-foreground">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map(({ campus, resumo }) => {
                  const porPtres = new Map(campus.celulas.map((celula) => [celula.ptres, celula]));
                  return (
                    <tr key={campus.campusUasg} data-testid={`a-descentralizar-${campus.campusUasg}`}>
                      <th
                        scope="row"
                        title={campus.nome}
                        className="sticky left-0 z-10 max-w-[112px] bg-card py-0.5 pr-2 text-left text-xs font-normal text-foreground sm:max-w-[200px] sm:text-sm"
                      >
                        <span className="flex min-w-0 items-baseline">
                          <span className="truncate">{campus.nome}</span>
                          {campus.semDescentralizacao ? <span aria-hidden className="shrink-0 pl-0.5 text-muted-foreground">*</span> : null}
                        </span>
                      </th>
                      {colunas.map((ptres) => {
                        const celula = porPtres.get(ptres);
                        return (
                          <Celula
                            key={ptres}
                            grupo={grupo}
                            celula={celula}
                            titulo={`${campus.nome} · PTRES ${ptres}${rotuloGrupo}`}
                            resumo={celula ? somar([celula], grupo) : { planejado: 0, descentralizado: 0, falta: 0 }}
                          />
                        );
                      })}
                      <Celula destaque grupo={grupo} titulo={`${campus.nome}${rotuloGrupo}`} resumo={resumo} />
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-card pt-1 pr-2 text-left text-xs font-semibold sm:text-sm">Total</th>
                  {colunas.map((ptres) => (
                    <Celula
                      key={ptres}
                      destaque
                      grupo={grupo}
                      titulo={`PTRES ${ptres}${rotuloGrupo}`}
                      resumo={totalPorPtres.get(ptres) ?? { planejado: 0, descentralizado: 0, falta: 0 }}
                    />
                  ))}
                  <Celula destaque grupo={grupo} titulo={`Todos os campi${rotuloGrupo}`} resumo={totalGeral} />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Legenda">
            <span>Descentralizado:</span>
            {['< 25%', '25–50%', '50–75%', '75–90%', '≥ 90%'].map((label, index) => (
              <span key={label} className="inline-flex items-center gap-1">
                <span aria-hidden className={`inline-block h-3 w-3 rounded-sm ${getHeatmapFaixa([0, 25, 50, 75, 90][index]).className.split(' ')[0]}`} />
                {label}
              </span>
            ))}
            <span>✓ completo</span>
          </div>
          {algumSemImportacao ? (
            <p className="mt-1 text-[11px] text-muted-foreground">* campus sem descentralizações importadas no SIAGES.</p>
          ) : null}
        </>
      )}
    </section>
  );
}

export function DashboardSaldoADescentralizar() {
  const query = useQuery({
    queryKey: ['dashboard-saldo-a-descentralizar'],
    queryFn: () => saldoADescentralizarService.getAll(),
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <DashboardSaldoADescentralizarView
      campi={query.data ?? []}
      isLoading={query.isLoading}
      isError={query.isError}
    />
  );
}
