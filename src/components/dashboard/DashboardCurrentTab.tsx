import { useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { ChevronRight, PiggyBank, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { ResponsiveDataView } from '@/components/design-system/ResponsiveDataView';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, normalizeCurrencyZero } from '@/lib/utils';
import type { Atividade, Descentralizacao, Empenho } from '@/types';
import type { EmpenhosForaDoPlanoResumo, PessoalResumo } from '@/utils/empenhosForaDoPlano';
import { GaugeChart } from './GaugeChart';
import { DashboardOrigemAtividadesModal } from './DashboardOrigemAtividadesModal';
import type { OrigemResumo as OrigemResumoCompleto } from '@/utils/origemSaldo';
import { DashboardOrigemMobileList, formatShortCurrency } from './DashboardOrigemMobileList';
import { formatCompactCurrency } from './utils';

type DashboardFilteredData = {
  atividades: Atividade[];
  empenhosCorrente: Empenho[];
  empenhosRap: Empenho[];
  descentralizacoes: Descentralizacao[];
};

type OrigemResumo = Pick<OrigemResumoCompleto, 'origem' | 'planejado' | 'empenhado' | 'saldo' | 'percentual'> &
  Partial<Pick<OrigemResumoCompleto, 'saldoSuap'>>;

type MensalResumo = {
  name: string;
  planejado: number;
  empenhado: number;
  liquidado: number;
  empenhadoEstimado?: boolean;
};

type BudgetTreemapChild = {
  name: string;
  dimensionCode: string;
  value: number;
  fill: string;
  textColor: string;
  nodeType: string;
  parentName: string;
};

type BudgetTreemapNode = {
  name: string;
  dimensionCode: string;
  value: number;
  fill: string;
  textColor: string;
  nodeType: string;
  children: BudgetTreemapChild[];
};

// Paleta de séries do design system Céu (azul-céu, ciano, azul profundo, âmbar, verde, cinza-azulado)

type DashboardCurrentTabProps = {
  isLoading: boolean;
  filteredData: DashboardFilteredData;
  totalPlanejado: number;
  totalEmpenhado: number;
  totalDescentralizado: number;
  aDescentralizar: number;
  percentualExecutado: number;
  totalLiquidado: number;
  totalPago: number;
  resumoForaDoPlano?: EmpenhosForaDoPlanoResumo;
  resumoPessoal?: PessoalResumo;
  /**
   * Esconde o card "Descentralizado" e os velocímetros (que medem contra o descentralizado). Na Reitoria
   * o escopo é a PROAD, que é quem descentraliza; o crédito recebido pela UG não é uma etapa do plano dela.
   */
  semDescentralizacao?: boolean;
  /** Na visão da PROAD, o mapa de calor dos campi ocupa o lugar dos velocímetros. */
  campiHeatmap?: ReactNode;
  dadosPorOrigem: OrigemResumo[];
  /**
   * Série mensal de planejado/empenhado/liquidado. O gráfico "Evolução da execução" saiu do
   * dashboard (substituído pelo gasto mensal por contrato); o cálculo segue coberto por testes.
   */
  dadosMensais: MensalResumo[];
  /** Painel "Gasto mensal por contrato", no lugar da antiga evolução da execução. */
  contractSpendPanel?: ReactNode;
  /** Tabela "RAP por origem de recurso", logo abaixo do detalhamento por origem. */
  rapOrigemPanel?: ReactNode;
  budgetTreemapData: BudgetTreemapNode[];
  activeBudgetDimension: string | null;
  highlightedBudgetDimension: string | null;
  hoveredBudgetDimension: string | null;
  onHoverBudgetDimension: (value: string | null) => void;
  onSelectBudgetDimension: (value?: string | null) => void;
  onSuccessAtividade?: () => void;
};

export function DashboardCurrentTab({
  isLoading,
  filteredData,
  totalPlanejado,
  totalEmpenhado,
  totalDescentralizado,
  aDescentralizar,
  totalLiquidado,
  totalPago,
  resumoForaDoPlano,
  resumoPessoal,
  semDescentralizacao = false,
  campiHeatmap,
  dadosPorOrigem,
  contractSpendPanel,
  rapOrigemPanel,
  budgetTreemapData,
  activeBudgetDimension,
  highlightedBudgetDimension,
  hoveredBudgetDimension,
  onHoverBudgetDimension,
  onSelectBudgetDimension,
  onSuccessAtividade,
}: DashboardCurrentTabProps) {
  const [selectedOrigem, setSelectedOrigem] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const inRouter = useInRouterContext();
  const auth = useOptionalAuth();

  const handleRowClick = (origem: string) => {
    setSelectedOrigem(origem);
    setIsModalOpen(true);
  };

  const percent = (value: number, total: number) => (total > 0 ? (value / total) * 100 : 0);

  const formatPercent = (value: number) => `${value.toFixed(1).replace('.', ',')}%`;
  const descentralizadoNegativo = aDescentralizar < 0;

  const sortedDadosPorOrigem = [...dadosPorOrigem].sort((a, b) => {
    const saldoDiff = normalizeCurrencyZero(b.saldo) - normalizeCurrencyZero(a.saldo);
    return saldoDiff !== 0 ? saldoDiff : b.planejado - a.planejado || a.origem.localeCompare(b.origem);
  });
  const totalOrigemPlanejado = sortedDadosPorOrigem.reduce((sum, item) => sum + item.planejado, 0);
  const totalOrigemEmpenhado = sortedDadosPorOrigem.reduce((sum, item) => sum + item.empenhado, 0);
  const totalOrigemSaldo = normalizeCurrencyZero(sortedDadosPorOrigem.reduce((sum, item) => sum + item.saldo, 0));
  const hasSaldoSuap = sortedDadosPorOrigem.some((item) => item.saldoSuap != null);
  const totalOrigemSaldoSuap = hasSaldoSuap
    ? normalizeCurrencyZero(sortedDadosPorOrigem.reduce((sum, item) => sum + (item.saldoSuap ?? 0), 0))
    : null;
  const totalOrigemPercentual = totalOrigemPlanejado > 0 ? (totalOrigemEmpenhado / totalOrigemPlanejado) * 100 : 0;

  const allFunnelCards: Array<{
    title: string;
    to: string;
    linkLabel: string;
    testId?: string;
    icon: typeof Wallet;
    iconClassName: string;
    steps: Array<{
      label: string;
      value: number;
      ratio: number;
      ratioLabel?: string;
      barClassName: string;
      textClassName: string;
    }>;
  }> = [
    {
      title: 'Planejado',
      to: '/planejamento/campus',
      linkLabel: 'Ir para Planejamento',
      icon: Wallet,
      iconClassName: 'text-brand-600',
      steps: [
        {
          label: 'Planejado',
          value: totalPlanejado,
          ratio: totalPlanejado > 0 ? 100 : 0,
          ratioLabel: `${filteredData.atividades.length} atividades`,
          barClassName: 'bg-brand-600',
          textClassName: 'text-brand-600',
        },
      ],
    },
    {
      title: 'Descentralizado',
      to: '/descentralizacoes',
      linkLabel: 'Ir para Descentralizações',
      icon: Receipt,
      iconClassName: descentralizadoNegativo ? 'text-destructive' : 'text-brand-600',
      steps: [
        {
          label: 'Descentralizado',
          value: totalDescentralizado,
          ratio: percent(totalDescentralizado, totalPlanejado),
          ratioLabel: `${formatPercent(percent(totalDescentralizado, totalPlanejado))} do planejado`,
          barClassName: descentralizadoNegativo ? 'bg-destructive' : 'bg-brand-600',
          textClassName: descentralizadoNegativo ? 'text-destructive' : 'text-brand-600',
        },
      ],
    },
    {
      title: 'Empenhado',
      to: '/empenhos',
      linkLabel: 'Ir para Empenhos',
      icon: TrendingUp,
      iconClassName: 'text-brand-500',
      steps: [
        {
          label: 'Empenhado',
          value: totalEmpenhado,
          ratio: percent(totalEmpenhado, totalPlanejado),
          ratioLabel: semDescentralizacao
            ? `${formatPercent(percent(totalEmpenhado, totalPlanejado))} do planejado`
            : `${formatPercent(percent(totalEmpenhado, totalPlanejado))} do planejado · ${formatPercent(percent(totalEmpenhado, totalDescentralizado))} do descentralizado`,
          barClassName: 'bg-brand-500',
          textClassName: 'text-brand-500',
        },
      ],
    },
    {
      title: 'Liquidado / Pago',
      to: '/liquidacoes-pagamentos',
      linkLabel: 'Ir para Liquidações e Pagamentos',
      testId: 'liquidado-pago-card',
      icon: PiggyBank,
      iconClassName: 'text-success',
      steps: [
        {
          label: 'Liquidado',
          value: totalLiquidado,
          ratio: percent(totalLiquidado, totalPlanejado),
          barClassName: 'bg-chart-cyan',
          textClassName: 'text-brand-aqua',
        },
        {
          label: 'Pago',
          value: totalPago,
          ratio: percent(totalPago, totalPlanejado),
          barClassName: 'bg-brand-green',
          textClassName: 'text-brand-green',
        },
      ],
    },
  ];

  const funnelCards = semDescentralizacao
    ? allFunnelCards.filter((card) => card.title !== 'Descentralizado')
    : allFunnelCards;

  return (
    <div className="space-y-6">
      {/* Cards iniciais em forma de funil: toda barra mede a etapa contra o Planejado
          (mesma régua do antigo gráfico "Funil de execução", que saiu da tela). */}
      <ol aria-label="Funil de execução" className={`grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 ${semDescentralizacao ? 'xl:grid-cols-3' : 'xl:grid-cols-4'}`}>
        {funnelCards.map((card) => {
          const canNavigate = auth ? auth.canAccessPath(card.to) : true;
          const cardClassName = `block h-full rounded-xl border border-border bg-card p-4 shadow-xs transition-all duration-200 sm:p-5${
            canNavigate
              ? ' group hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
              : ''
          }`;
          const cardBody = (
            <>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">{card.title}</span>
                <div className="flex items-center gap-1">
                  <card.icon className={`h-4 w-4 shrink-0 ${card.iconClassName}`} aria-hidden />
                  {canNavigate ? (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-primary"
                      aria-hidden
                    />
                  ) : null}
                </div>
              </div>
              <div className={card.steps.length > 1 ? 'space-y-2.5' : 'space-y-3'}>
                {card.steps.map((step) => (
                  <div key={step.label}>
                    {card.steps.length > 1 ? (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{step.label}</span>
                        {isLoading ? (
                          <span className="h-4 w-24 animate-pulse rounded bg-muted" />
                        ) : (
                          <span className={`text-base font-bold tracking-tight tabular-nums ${step.textClassName}`}>
                            {formatCurrency(step.value)}
                          </span>
                        )}
                      </div>
                    ) : isLoading ? (
                      <span className="block h-7 w-3/5 animate-pulse rounded bg-muted" />
                    ) : (
                      <p
                        className={`text-xl font-bold leading-tight tracking-[-0.03em] tabular-nums sm:text-[26px] ${step.textClassName}`}
                      >
                        {formatCurrency(step.value)}
                      </p>
                    )}
                    <div
                      className={
                        card.steps.length > 1
                          ? 'mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted'
                          : 'mt-2 h-1.5 overflow-hidden rounded-full bg-muted'
                      }
                      role="progressbar"
                      aria-label={`${step.label} sobre o planejado`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(Math.min(step.ratio, 100))}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-700 ease-spring ${step.barClassName}`}
                        style={{ width: `${Math.min(step.ratio, 100)}%` }}
                      />
                    </div>
                    {!isLoading && step.ratioLabel ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">{step.ratioLabel}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </>
          );

          return (
            <li key={card.title} data-testid={card.testId}>
              {canNavigate ? (
                inRouter ? (
                  <Link to={card.to} aria-label={card.linkLabel} title={card.linkLabel} className={cardClassName}>
                    {cardBody}
                  </Link>
                ) : (
                  <a href={card.to} aria-label={card.linkLabel} title={card.linkLabel} className={cardClassName}>
                    {cardBody}
                  </a>
                )
              ) : (
                <div className={cardClassName}>{cardBody}</div>
              )}
            </li>
          );
        })}
      </ol>

      {resumoPessoal && (resumoPessoal.quantidade > 0 || resumoPessoal.planejado > 0) ? (
        <section
          aria-label="Pessoal e benefícios"
          data-testid="empenhado-pessoal"
          className="rounded-xl border border-border border-l-4 border-l-brand-600 bg-card p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-600">Pessoal e benefícios</p>
              <p className="text-xs text-muted-foreground">
                Folha, encargos e benefícios (PTRES da DIGPE e natureza 31). O crédito é suplementado ao longo do ano; não entra em Empenhado x Planejado.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-6 text-right">
              <div>
                <p className="text-xs text-muted-foreground">Planejado</p>
                <p className="text-base font-bold tracking-tight">{formatCurrency(resumoPessoal.planejado)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Empenhado</p>
                <p className="text-base font-bold tracking-tight">{formatCurrency(resumoPessoal.empenhado)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Do planejado</p>
                <p className="text-base font-bold tracking-tight">{percent(resumoPessoal.empenhado, resumoPessoal.planejado).toFixed(1)}%</p>
              </div>
            </div>
          </div>
          <Table className="mt-3">
            <TableHeader>
              <TableRow>
                <TableHead>PTRES</TableHead>
                <TableHead>Exemplo de objeto</TableHead>
                <TableHead className="text-right">NEs</TableHead>
                <TableHead className="text-right">Empenhado</TableHead>
                <TableHead className="text-right">Pago</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resumoPessoal.porOrigem.map((item) => (
                <TableRow key={item.origem}>
                  <TableCell className="font-medium">{item.origem}</TableCell>
                  <TableCell className="max-w-[420px] truncate text-muted-foreground" title={item.descricao}>{item.descricao || '—'}</TableCell>
                  <TableCell className="text-right">{item.quantidade}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.empenhado)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.pago)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      {semDescentralizacao ? (campiHeatmap ?? null) : (
      <section aria-label="Velocímetros de execução" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          { title: 'Empenhado / Descentralizado', value: totalEmpenhado, label: 'Empenhado' },
          { title: 'Liquidado / Descentralizado', value: totalLiquidado, label: 'Liquidado' },
        ].map((gauge) => (
          <div
            key={gauge.title}
            className="flex min-h-[226px] items-stretch justify-center rounded-xl border border-border bg-card p-5 shadow-xs transition-shadow duration-200 hover:shadow-md"
          >
            <div className="flex w-full max-w-[420px] flex-col items-center justify-between">
              <p className="mb-1 text-center text-xs font-semibold text-muted-foreground">{gauge.title}</p>
              <GaugeChart
                value={gauge.value}
                total={totalDescentralizado}
                label={gauge.label}
                sublabel="sobre Descentralizado"
                isLoading={isLoading}
              />
            </div>
          </div>
        ))}
      </section>
      )}

      {contractSpendPanel ? <div className="min-w-0">{contractSpendPanel}</div> : null}

      <Card className="card-system overflow-hidden" role="region" aria-label="Detalhamento por origem">
        <CardContent className="p-0">
          <ResponsiveDataView
            mobile={
              <DashboardOrigemMobileList
                ariaLabel="Detalhamento por origem"
                caption="Empenhado de planejado · a empenhar"
                actionLabel="ver atividades com saldo"
                emptyMessage="Nenhuma origem de recurso correspondente aos filtros foi encontrada."
                onSelect={handleRowClick}
                items={sortedDadosPorOrigem.map((item) => {
                  const saldo = normalizeCurrencyZero(item.saldo);
                  return {
                    origem: item.origem,
                    percentual: item.percentual,
                    resumo: `${formatShortCurrency(item.empenhado)} de ${formatShortCurrency(item.planejado)}`,
                    detalhe: `a empenhar ${formatShortCurrency(saldo)}`,
                    detalheClassName: saldo >= 0 ? 'text-status-success' : 'text-status-error',
                  };
                })}
                summary={
                  sortedDadosPorOrigem.length > 0
                    ? {
                        origem: 'Total',
                        percentual: totalOrigemPercentual,
                        resumo: `${formatShortCurrency(totalOrigemEmpenhado)} de ${formatShortCurrency(totalOrigemPlanejado)}`,
                        detalhe: `a empenhar ${formatShortCurrency(totalOrigemSaldo)}`,
                        detalheClassName: totalOrigemSaldo >= 0 ? 'text-status-success' : 'text-status-error',
                      }
                    : undefined
                }
              />
            }
            table={
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted">
                <TableRow className="border-b border-border-default/50 hover:bg-transparent">
                  <TableHead className="h-11 px-6 text-xs font-semibold uppercase tracking-wider">Origem de Recurso</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Planejado</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Empenhado</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider" title="Planejado menos o empenhado no SIAFI">A empenhar</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider" title="Saldo disponível das atividades no SUAP: já desconta requisições ainda sem empenho">Livre no SUAP</TableHead>
                  <TableHead className="h-11 px-6 text-right text-xs font-semibold uppercase tracking-wider">Execução</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedDadosPorOrigem.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-32 text-center italic text-muted-foreground">
                      Nenhuma origem de recurso correspondente aos filtros foi encontrada.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedDadosPorOrigem.map((item, index) => {
                    const saldo = normalizeCurrencyZero(item.saldo);
                    return (
                    <TableRow
                      key={index}
                      className="border-b transition-colors last:border-0 row-hover cursor-pointer group focus-visible:outline-none focus-visible:bg-accent"
                      onClick={() => handleRowClick(item.origem)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleRowClick(item.origem);
                        }
                      }}
                      title={`Clique para ver as atividades com saldo da origem ${item.origem}`}
                    >
                      <TableCell className="px-6 py-4 text-sm font-medium">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-text-primary group-hover:text-primary transition-colors">
                            {item.origem}
                          </span>
                          <span className="text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 font-normal">
                            (ver atividades)
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-4 text-right font-mono text-sm">{formatCurrency(item.planejado)}</TableCell>
                      <TableCell className="px-4 py-4 text-right font-mono text-sm">{formatCurrency(item.empenhado)}</TableCell>
                      <TableCell className={`px-4 py-4 text-right font-mono text-sm font-semibold ${saldo >= 0 ? 'text-status-success' : 'text-status-error'}`}>
                        {formatCurrency(saldo)}
                      </TableCell>
                      <TableCell className="px-4 py-4 text-right font-mono text-sm text-text-secondary">
                        {item.saldoSuap != null ? formatCurrency(item.saldoSuap) : <span className="font-sans text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Progress value={Math.min(item.percentual, 100)} className="h-2 w-16" />
                          <span className="w-12 text-right text-sm text-muted-foreground">{item.percentual.toFixed(0)}%</span>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })
                )}
              </TableBody>
              {sortedDadosPorOrigem.length > 0 ? (
                <TableFooter className="border-t border-border bg-muted/60">
                  <TableRow className="hover:bg-transparent">
                    <TableCell className="px-6 py-3.5 text-sm font-bold text-text-primary">Total</TableCell>
                    <TableCell className="px-4 py-3.5 text-right font-mono text-sm font-bold">{formatCurrency(totalOrigemPlanejado)}</TableCell>
                    <TableCell className="px-4 py-3.5 text-right font-mono text-sm font-bold">{formatCurrency(totalOrigemEmpenhado)}</TableCell>
                    <TableCell className={`px-4 py-3.5 text-right font-mono text-sm font-bold ${totalOrigemSaldo >= 0 ? 'text-status-success' : 'text-status-error'}`}>
                      {formatCurrency(totalOrigemSaldo)}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-right font-mono text-sm font-bold text-text-secondary">
                      {totalOrigemSaldoSuap != null ? formatCurrency(totalOrigemSaldoSuap) : '—'}
                    </TableCell>
                    <TableCell className="px-6 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Progress value={Math.min(totalOrigemPercentual, 100)} className="h-2 w-16" />
                        <span className="w-12 text-right text-sm font-semibold text-foreground">{totalOrigemPercentual.toFixed(0)}%</span>
                      </div>
                    </TableCell>
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
            {hasSaldoSuap ? (
              <p className="border-t border-border px-6 py-2.5 text-[11px] text-muted-foreground" data-testid="origem-saldo-nota">
                <strong className="font-semibold text-text-secondary">A empenhar</strong> é o planejado menos o empenhado no SIAFI.{' '}
                <strong className="font-semibold text-text-secondary">Livre no SUAP</strong> é o saldo disponível das atividades, que já desconta requisições ainda sem empenho. A diferença entre os dois está em requisição.
              </p>
            ) : null}
          </div>
            }
          />
        </CardContent>
      </Card>

      {resumoForaDoPlano && resumoForaDoPlano.quantidade > 0 ? (
        <section
          aria-label="Empenhado fora do plano"
          data-testid="empenhado-fora-do-plano"
          className="rounded-xl border border-border border-l-4 border-l-brand-sky bg-card p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-sky">Fora do plano</p>
              <p className="text-xs text-muted-foreground">
                Empenhado de TED e fontes externas, sem PTRES no planejamento do campus. Não entra em Empenhado x Planejado.
              </p>
            </div>
            <div className="text-right">
              {isLoading ? (
                <span className="inline-block h-6 w-32 animate-pulse rounded bg-muted" />
              ) : (
                <p className="text-xl font-bold tracking-tight">{formatCurrency(resumoForaDoPlano.empenhado)}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {resumoForaDoPlano.quantidade} {resumoForaDoPlano.quantidade === 1 ? 'NE' : 'NEs'} · pago {formatCurrency(resumoForaDoPlano.pago)}
              </p>
            </div>
          </div>
          <Table className="mt-3">
            <TableHeader>
              <TableRow>
                <TableHead>PTRES</TableHead>
                <TableHead>Exemplo de objeto</TableHead>
                <TableHead className="text-right">NEs</TableHead>
                <TableHead className="text-right">Empenhado</TableHead>
                <TableHead className="text-right">Pago</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resumoForaDoPlano.porOrigem.map((item) => (
                <TableRow key={item.origem}>
                  <TableCell className="font-medium">{item.origem}</TableCell>
                  <TableCell className="max-w-[420px] truncate text-muted-foreground" title={item.descricao}>{item.descricao || '—'}</TableCell>
                  <TableCell className="text-right">{item.quantidade}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.empenhado)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(item.pago)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      {rapOrigemPanel}

      <DashboardOrigemAtividadesModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        origem={selectedOrigem}
        atividades={filteredData.atividades}
        empenhos={filteredData.empenhosCorrente}
        onSuccessAtividade={onSuccessAtividade}
      />
    </div>
  );
}
