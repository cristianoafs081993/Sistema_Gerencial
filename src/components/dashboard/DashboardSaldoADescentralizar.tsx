import { useMemo, useState } from 'react';
import { formatPercentTruncado } from '@/utils/percentFormat';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn, formatCurrency } from '@/lib/utils';
import {
  faltaDescentralizar,
  saldoADescentralizarService,
  type SaldoADescentralizarCampus,
  type SaldoADescentralizarCelula,
  type SaldoADescentralizarPi,
  type ValoresPorGrupo,
} from '@/services/saldoADescentralizar';
import {
  DashboardSaldoADescentralizarAuditoriaSheet,
  type LoadAuditoriaFn,
  type SelecaoAuditoriaCelula,
} from './DashboardSaldoADescentralizarAuditoriaSheet';

type Grupo = keyof ValoresPorGrupo;

const GRUPOS: { value: Grupo; label: string }[] = [
  { value: 'total', label: 'Total' },
  { value: 'custeio', label: 'Custeio' },
  { value: 'capital', label: 'Capital' },
];

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** "1,2 mi", "350 mil": cabe na célula estreita da matriz no celular. */
export const formatCompacto = (value: number) => compacto.format(Math.round(value)).replace(/\u00a0/g, ' ');

const formatPercent = (value: number) => formatPercentTruncado(value, 0);

/** Diferenças abaixo de 50 centavos são arredondamento, não saldo. */
const TOLERANCIA = 0.5;

/**
 * Três estados, uma cor cada: verde recebeu tudo, amarelo ainda falta receber, vermelho recebeu a mais.
 * Tons claros com texto escuro da mesma família, como o mapa de execução por campus.
 */
const TONS = {
  completo: { className: 'bg-emerald-100 text-emerald-900', legenda: 'Recebeu tudo' },
  falta: { className: 'bg-amber-100 text-amber-900', legenda: 'Falta receber' },
  excesso: { className: 'bg-red-100 text-red-900', legenda: 'Recebeu a mais' },
} as const;

type Tom = keyof typeof TONS;

const excessoDescentralizado = (celula: SaldoADescentralizarCelula, grupo: Grupo) =>
  Math.max(celula.descentralizado[grupo] - celula.planejado[grupo], 0);

const somar = (celulas: SaldoADescentralizarCelula[], grupo: Grupo) => celulas.reduce(
  (acc, celula) => ({
    planejado: acc.planejado + celula.planejado[grupo],
    descentralizado: acc.descentralizado + Math.min(celula.descentralizado[grupo], celula.planejado[grupo]),
    falta: acc.falta + faltaDescentralizar(celula, grupo),
    excesso: acc.excesso + excessoDescentralizado(celula, grupo),
  }),
  { planejado: 0, descentralizado: 0, falta: 0, excesso: 0 },
);

type Resumo = ReturnType<typeof somar>;

/** O excesso tem precedência: é anomalia (NC duplicada, erro de importação) e precisa de revisão. */
const tomDoResumo = (resumo: Resumo): Tom => {
  if (resumo.excesso >= TOLERANCIA) return 'excesso';
  return resumo.falta >= TOLERANCIA ? 'falta' : 'completo';
};

function Detalhe({ titulo, resumo, celula, grupo }: {
  titulo: string;
  resumo: Resumo;
  celula?: SaldoADescentralizarCelula;
  grupo: Grupo;
}) {
  const linhas: [string, number][] = [
    ['Planejado', resumo.planejado],
    ['Descentralizado', resumo.descentralizado + resumo.excesso],
    ['Falta descentralizar', resumo.falta],
  ];
  if (resumo.excesso >= TOLERANCIA) linhas.push(['Recebido a mais', resumo.excesso]);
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

function Celula({ resumo, titulo, celula, grupo, destaque, onSelect }: {
  resumo: Resumo;
  titulo: string;
  celula?: SaldoADescentralizarCelula;
  grupo: Grupo;
  destaque?: boolean;
  onSelect?: () => void;
}) {
  const tom = tomDoResumo(resumo);
  if (resumo.planejado <= 0 && tom !== 'excesso') {
    return (
      <td className="p-0.5">
        <div aria-label={`${titulo}: sem planejamento`} className="flex h-9 items-center justify-center text-xs text-muted-foreground/60">·</div>
      </td>
    );
  }
  const rotulo = tom === 'excesso'
    ? `recebeu ${formatCurrency(resumo.excesso)} a mais`
    : tom === 'falta'
      ? `falta descentralizar ${formatCurrency(resumo.falta)} de ${formatCurrency(resumo.planejado)} (${formatPercent((resumo.descentralizado / resumo.planejado) * 100)} descentralizado)`
      : `falta descentralizar ${formatCurrency(0)} de ${formatCurrency(resumo.planejado)} (100% descentralizado)`;
  const conteudo = tom === 'excesso' ? `+${formatCompacto(resumo.excesso)}` : tom === 'falta' ? formatCompacto(resumo.falta) : '✓';
  const buttonClassName = cn(
    'flex h-9 w-full items-center justify-center rounded-md px-1 text-xs tabular-nums transition-shadow hover:ring-2 hover:ring-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    TONS[tom].className,
    destaque ? 'font-bold' : 'font-semibold',
  );

  if (onSelect) {
    return (
      <td className="p-0.5">
        <button
          type="button"
          onClick={onSelect}
          aria-label={`${titulo}: ${rotulo}`}
          className={buttonClassName}
        >
          {conteudo}
        </button>
      </td>
    );
  }

  return (
    <td className="p-0.5">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${titulo}: ${rotulo}`}
            className={buttonClassName}
          >
            {conteudo}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3">
          <Detalhe titulo={titulo} resumo={resumo} celula={celula} grupo={grupo} />
        </PopoverContent>
      </Popover>
    </td>
  );
}

const ZERO: Resumo = { planejado: 0, descentralizado: 0, falta: 0, excesso: 0 };

/** O PI vira uma "célula" própria para reaproveitar a soma, a cor e o detalhe da célula do PTRES. */
const celulaDoPi = (ptres: string, pi: SaldoADescentralizarPi): SaldoADescentralizarCelula => ({
  ptres,
  planejado: pi.planejado,
  descentralizado: pi.descentralizado,
});

export function DashboardSaldoADescentralizarView({ campi, isLoading, isError, loadAuditoria }: {
  campi: SaldoADescentralizarCampus[];
  isLoading?: boolean;
  isError?: boolean;
  loadAuditoria?: LoadAuditoriaFn;
}) {
  const [grupo, setGrupo] = useState<Grupo>('total');
  const [expandidos, setExpandidos] = useState<ReadonlySet<string>>(new Set());
  const [selecaoAuditoria, setSelecaoAuditoria] = useState<SelecaoAuditoriaCelula | null>(null);

  const { linhas, colunas, totalPorPtres, totalGeral, pisPorPtres, totalPorPi } = useMemo(() => {
    const porPtres = new Map<string, SaldoADescentralizarCelula[]>();
    campi.forEach((campus) => campus.celulas.forEach((celula) => {
      porPtres.set(celula.ptres, [...(porPtres.get(celula.ptres) ?? []), celula]);
    }));
    const totalPorPtres = new Map(Array.from(porPtres.entries()).map(([ptres, celulas]) => [ptres, somar(celulas, grupo)]));
    const colunas = Array.from(totalPorPtres.entries())
      .filter(([, resumo]) => resumo.planejado > 0 || resumo.excesso >= TOLERANCIA)
      .sort(([a, ra], [b, rb]) => rb.falta - ra.falta || rb.planejado - ra.planejado || a.localeCompare(b))
      .map(([ptres]) => ptres);
    const linhas = campi
      .map((campus) => ({ campus, resumo: somar(campus.celulas, grupo) }))
      .filter(({ resumo }) => resumo.planejado > 0 || resumo.excesso >= TOLERANCIA)
      .sort((a, b) => b.resumo.falta - a.resumo.falta || a.campus.nome.localeCompare(b.campus.nome));
    const totalGeral = somar(campi.flatMap((campus) => campus.celulas), grupo);

    // Planos internos de cada PTRES: só os que têm planejamento (ou excesso) no grupo escolhido.
    const pisPorPtres = new Map<string, string[]>();
    const totalPorPi = new Map<string, Resumo>();
    colunas.forEach((ptres) => {
      const porPi = new Map<string, SaldoADescentralizarCelula[]>();
      (porPtres.get(ptres) ?? []).forEach((celula) => celula.pis?.forEach((pi) => {
        porPi.set(pi.planoInterno, [...(porPi.get(pi.planoInterno) ?? []), celulaDoPi(ptres, pi)]);
      }));
      const resumos = Array.from(porPi.entries())
        .map(([pi, celulas]) => [pi, somar(celulas, grupo)] as const)
        .filter(([, resumo]) => resumo.planejado > 0 || resumo.excesso >= TOLERANCIA)
        .sort(([a, ra], [b, rb]) => rb.falta - ra.falta || rb.planejado - ra.planejado || a.localeCompare(b));
      resumos.forEach(([pi, resumo]) => totalPorPi.set(`${ptres}|${pi}`, resumo));
      pisPorPtres.set(ptres, resumos.map(([pi]) => pi));
    });
    return { linhas, colunas, totalPorPtres, totalGeral, pisPorPtres, totalPorPi };
  }, [campi, grupo]);

  const rotuloGrupo = grupo === 'total' ? '' : ` (${grupo})`;
  const algumSemImportacao = linhas.some(({ campus }) => campus.semDescentralizacao);
  // Só abre quem tem mais de um PI: com um só, o PI é o próprio PTRES.
  const detalhavel = (ptres: string) => (pisPorPtres.get(ptres)?.length ?? 0) > 1;
  const aberto = (ptres: string) => expandidos.has(ptres) && detalhavel(ptres);
  const algumAberto = colunas.some(aberto);
  const algumDetalhavel = colunas.some(detalhavel);
  const alternar = (ptres: string) => setExpandidos((atual) => {
    const proximo = new Set(atual);
    if (!proximo.delete(ptres)) proximo.add(ptres);
    return proximo;
  });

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
                  <th scope="col" rowSpan={algumAberto ? 2 : 1} className="sticky left-0 z-10 bg-card pb-1 pr-2 text-left font-medium">Campus</th>
                  {colunas.map((ptres) => (
                    <th
                      key={ptres}
                      scope="col"
                      colSpan={aberto(ptres) ? pisPorPtres.get(ptres)!.length : 1}
                      rowSpan={!aberto(ptres) && algumAberto ? 2 : 1}
                      className="min-w-[64px] pb-1 text-center font-medium tabular-nums"
                    >
                      {detalhavel(ptres) ? (
                        <button
                          type="button"
                          aria-expanded={aberto(ptres)}
                          aria-label={`PTRES ${ptres}: ${aberto(ptres) ? 'recolher' : 'detalhar'} por plano interno`}
                          onClick={() => alternar(ptres)}
                          className="inline-flex items-center gap-0.5 rounded px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {aberto(ptres) ? <ChevronDown aria-hidden className="h-3 w-3" /> : <ChevronRight aria-hidden className="h-3 w-3" />}
                          {ptres}
                        </button>
                      ) : ptres}
                    </th>
                  ))}
                  <th scope="col" rowSpan={algumAberto ? 2 : 1} className="min-w-[72px] pb-1 text-center font-semibold text-foreground">Total</th>
                </tr>
                {algumAberto ? (
                  <tr className="text-[10px] text-muted-foreground">
                    {colunas.filter(aberto).flatMap((ptres) => pisPorPtres.get(ptres)!.map((pi) => (
                      <th key={`${ptres}|${pi}`} scope="col" title={`PTRES ${ptres} · PI ${pi}`} className="min-w-[84px] pb-1 text-center font-medium tabular-nums">{pi}</th>
                    )))}
                  </tr>
                ) : null}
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
                      {colunas.flatMap((ptres) => {
                        const celula = porPtres.get(ptres);
                        if (aberto(ptres)) {
                          return pisPorPtres.get(ptres)!.map((pi) => {
                            const doPi = celula?.pis?.find((item) => item.planoInterno === pi);
                            const celulaPi = doPi ? celulaDoPi(ptres, doPi) : undefined;
                            const titulo = `${campus.nome} · PTRES ${ptres} · PI ${pi}${rotuloGrupo}`;
                            const resumoPi = celulaPi ? somar([celulaPi], grupo) : ZERO;
                            return (
                              <Celula
                                key={`${ptres}|${pi}`}
                                grupo={grupo}
                                celula={celulaPi}
                                titulo={titulo}
                                resumo={resumoPi}
                                onSelect={() => setSelecaoAuditoria({
                                  campusUasg: campus.campusUasg,
                                  campusNome: campus.nome,
                                  ptres,
                                  planoInterno: pi,
                                  grupo,
                                  titulo,
                                  resumo: resumoPi,
                                  celula: celulaPi,
                                })}
                              />
                            );
                          });
                        }
                        const titulo = `${campus.nome} · PTRES ${ptres}${rotuloGrupo}`;
                        const resumoCelula = celula ? somar([celula], grupo) : ZERO;
                        return [(
                          <Celula
                            key={ptres}
                            grupo={grupo}
                            celula={celula}
                            titulo={titulo}
                            resumo={resumoCelula}
                            onSelect={() => setSelecaoAuditoria({
                              campusUasg: campus.campusUasg,
                              campusNome: campus.nome,
                              ptres,
                              grupo,
                              titulo,
                              resumo: resumoCelula,
                              celula,
                            })}
                          />
                        )];
                      })}
                      <Celula
                        destaque
                        grupo={grupo}
                        titulo={`${campus.nome}${rotuloGrupo}`}
                        resumo={resumo}
                        onSelect={() => setSelecaoAuditoria({
                          campusUasg: campus.campusUasg,
                          campusNome: campus.nome,
                          grupo,
                          titulo: `${campus.nome}${rotuloGrupo}`,
                          resumo,
                        })}
                      />
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-card pt-1 pr-2 text-left text-xs font-semibold sm:text-sm">Total</th>
                  {colunas.flatMap((ptres) => {
                    if (aberto(ptres)) {
                      return pisPorPtres.get(ptres)!.map((pi) => (
                        <Celula
                          key={`${ptres}|${pi}`}
                          destaque
                          grupo={grupo}
                          titulo={`PTRES ${ptres} · PI ${pi}${rotuloGrupo}`}
                          resumo={totalPorPi.get(`${ptres}|${pi}`) ?? ZERO}
                        />
                      ));
                    }
                    return [(
                      <Celula
                        key={ptres}
                        destaque
                        grupo={grupo}
                        titulo={`PTRES ${ptres}${rotuloGrupo}`}
                        resumo={totalPorPtres.get(ptres) ?? ZERO}
                      />
                    )];
                  })}
                  <Celula destaque grupo={grupo} titulo={`Todos os campi${rotuloGrupo}`} resumo={totalGeral} />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Legenda">
            {(Object.keys(TONS) as Tom[]).map((tom) => (
              <span key={tom} className="inline-flex items-center gap-1">
                <span aria-hidden className={`inline-block h-3 w-3 rounded-sm ${TONS[tom].className.split(' ')[0]}`} />
                {TONS[tom].legenda}
                {tom === 'completo' ? ' (✓)' : tom === 'falta' ? ' (valor que falta)' : ' (+valor a mais)'}
              </span>
            ))}
          </div>
          {algumDetalhavel ? (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Toque no código do PTRES para detalhar por plano interno (PI).
              {algumAberto ? ' Onde há saldo de conta importado, o valor por PI é rateado pelo peso das notas de crédito.' : ''}
            </p>
          ) : null}
          {algumSemImportacao ? (
            <p className="mt-1 text-[11px] text-muted-foreground">* campus sem descentralizações importadas no SIAGES.</p>
          ) : null}
          <DashboardSaldoADescentralizarAuditoriaSheet
            selecao={selecaoAuditoria}
            onClose={() => setSelecaoAuditoria(null)}
            loadAuditoria={loadAuditoria}
          />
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
