import { useState, type ReactNode } from 'react';
import { PiggyBank, Receipt, TrendingUp, Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartPanel } from '@/components/design-system/ChartPanel';
import { ResponsiveDataView } from '@/components/design-system/ResponsiveDataView';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/utils';
import type { Atividade, Descentralizacao, Empenho } from '@/types';
import type { EmpenhosForaDoPlanoResumo, PessoalResumo } from '@/utils/empenhosForaDoPlano';
import { GaugeChart } from './GaugeChart';
import { DashboardOrigemAtividadesModal } from './DashboardOrigemAtividadesModal';
import { DashboardOrigemMobileList, formatShortCurrency } from './DashboardOrigemMobileList';
import { formatCompactCurrency } from './utils';

type DashboardFilteredData = {
  atividades: Atividade[];
  empenhosCorrente: Empenho[];
  empenhosRap: Empenho[];
  descentralizacoes: Descentralizacao[];
};

type OrigemResumo = {
  origem: string;
  planejado: number;
  empenhado: number;
  saldo: number;
  percentual: number;
};

type MensalResumo = {
  name: string;
  planejado: number;
  empenhado: number;
  liquidado: number;
  empenhadoEstimado?: boolean;
};

type NaturezaResumo = {
  name: string;
  value: number;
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
const SERIES_COLORS = ['#1E88E5', '#00B7DC', '#1565C0', '#F2A93B', '#2E9E6A', '#7C8DA6', '#90CAF9', '#D64545'];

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
  dadosDescentralizacao: Array<Record<string, string | number>>;
  uniqueOrigens: string[];
  dadosPorNatureza: NaturezaResumo[];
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
  dadosPorOrigem,
  contractSpendPanel,
  rapOrigemPanel,
  budgetTreemapData,
  activeBudgetDimension,
  highlightedBudgetDimension,
  hoveredBudgetDimension,
  onHoverBudgetDimension,
  onSelectBudgetDimension,
  dadosDescentralizacao,
  uniqueOrigens,
  dadosPorNatureza,
  onSuccessAtividade,
}: DashboardCurrentTabProps) {
  const [selectedOrigem, setSelectedOrigem] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleRowClick = (origem: string) => {
    setSelectedOrigem(origem);
    setIsModalOpen(true);
  };

  const percent = (value: number, total: number) => (total > 0 ? (value / total) * 100 : 0);

  const formatPercent = (value: number) => `${value.toFixed(1).replace('.', ',')}%`;
  const descentralizadoNegativo = aDescentralizar < 0;

  const funnelCards = [
    {
      title: 'Planejado',
      icon: Wallet,
      iconClassName: 'text-primary',
      steps: [
        {
          label: 'Planejado',
          value: totalPlanejado,
          ratio: totalPlanejado > 0 ? 100 : 0,
          ratioLabel: `${filteredData.atividades.length} atividades`,
          barClassName: 'bg-primary',
          textClassName: 'text-primary',
        },
      ],
    },
    {
      title: 'Descentralizado',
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
      icon: TrendingUp,
      iconClassName: 'text-brand-sky',
      steps: [
        {
          label: 'Empenhado',
          value: totalEmpenhado,
          ratio: percent(totalEmpenhado, totalPlanejado),
          ratioLabel: `${formatPercent(percent(totalEmpenhado, totalPlanejado))} do planejado · ${formatPercent(percent(totalEmpenhado, totalDescentralizado))} do descentralizado`,
          barClassName: 'bg-brand-sky',
          textClassName: 'text-brand-sky',
        },
      ],
    },
    {
      title: 'Liquidado / Pago',
      testId: 'liquidado-pago-card',
      icon: PiggyBank,
      iconClassName: 'text-success',
      steps: [
        {
          label: 'Liquidado',
          value: totalLiquidado,
          ratio: percent(totalLiquidado, totalPlanejado),
          ratioLabel: `${formatPercent(percent(totalLiquidado, totalEmpenhado))} do empenhado`,
          barClassName: 'bg-brand-cyan',
          textClassName: 'text-brand-aqua',
        },
        {
          label: 'Pago',
          value: totalPago,
          ratio: percent(totalPago, totalPlanejado),
          ratioLabel: `${formatPercent(percent(totalPago, totalLiquidado))} do liquidado`,
          barClassName: 'bg-brand-green',
          textClassName: 'text-brand-green',
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Cards iniciais em forma de funil: toda barra mede a etapa contra o Planejado
          (mesma régua do antigo gráfico "Funil de execução", que saiu da tela). */}
      <ol aria-label="Funil de execução" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {funnelCards.map((card) => (
          <li
            key={card.title}
            data-testid={card.testId}
            className="rounded-xl border border-border bg-card p-4 shadow-xs transition-shadow duration-200 hover:shadow-md sm:p-5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{card.title}</span>
              <card.icon className={`h-4 w-4 shrink-0 ${card.iconClassName}`} aria-hidden />
            </div>
            <div className="space-y-3">
              {card.steps.map((step) => (
                <div key={step.label}>
                  {card.steps.length > 1 ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted-foreground">{step.label}</span>
                      {isLoading ? (
                        <span className="h-4 w-24 animate-pulse rounded bg-muted" />
                      ) : (
                        <span className={`text-base font-bold tracking-tight tabular-nums ${step.textClassName}`}>{formatCurrency(step.value)}</span>
                      )}
                    </div>
                  ) : isLoading ? (
                    <span className="block h-7 w-3/5 animate-pulse rounded bg-muted" />
                  ) : (
                    <p className={`text-xl font-bold leading-tight tracking-[-0.03em] tabular-nums sm:text-[26px] ${step.textClassName}`}>
                      {formatCurrency(step.value)}
                    </p>
                  )}
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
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
                  {!isLoading ? <p className="mt-1 text-[11px] text-muted-foreground">{step.ratioLabel}</p> : null}
                </div>
              ))}
            </div>
          </li>
        ))}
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

      {contractSpendPanel ? <div className="min-w-0">{contractSpendPanel}</div> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartPanel
          title="Descentralizações"
          description="Volume distribuído por dimensão"
          loading={isLoading}
          heightClassName="h-[350px]"
        >
          <div className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dadosDescentralizacao} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} stroke="hsl(var(--border))" />
                <XAxis type="number" tickFormatter={(value) => `R$${(value / 1000).toFixed(0)}k`} tick={{ fill: 'currentColor', fontSize: 12 }} className="text-muted-foreground" />
                <YAxis dataKey="name" type="category" width={120} tick={{ fill: 'currentColor', fontSize: 11 }} className="text-muted-foreground" />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Legend
                  verticalAlign="bottom"
                  content={(props) => {
                    const { payload } = props;
                    if (!payload || !payload.length) return null;
                    return (
                      <div className="flex w-full flex-nowrap items-center justify-center gap-3 overflow-x-auto pt-2 text-xs select-none">
                        {payload.map((entry: any, index: number) => (
                          <span
                            key={`legend-item-${entry.value || index}`}
                            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                          >
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                              style={{ backgroundColor: entry.color }}
                            />
                            <span className="text-xs font-semibold" style={{ color: entry.color }}>
                              {entry.value}
                            </span>
                          </span>
                        ))}
                      </div>
                    );
                  }}
                />
                {uniqueOrigens.map((origem, index) => (
                  <Bar
                    key={origem}
                    dataKey={origem}
                    stackId="a"
                    fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                    barSize={24}
                    shape={(props: any) => {
                      const payload = props.payload;
                      if (!payload || !props.width || props.width <= 0) {
                        return <Rectangle {...props} radius={[0, 0, 0, 0]} />;
                      }
                      const activeKeys = uniqueOrigens.filter((key) => Math.abs(Number(payload[key] || 0)) > 0);
                      const isLast = activeKeys[activeKeys.length - 1] === origem;
                      return <Rectangle {...props} radius={isLast ? [0, 4, 4, 0] : [0, 0, 0, 0]} />;
                    }}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>

        <ChartPanel
          title="Top naturezas"
          description="Valor empenhado por natureza de despesa"
          loading={isLoading}
          heightClassName="h-[350px]"
        >
          <div className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dadosPorNatureza} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} stroke="hsl(var(--border))" />
                <XAxis type="number" tickFormatter={(value) => `R$${(value / 1000).toFixed(0)}k`} tick={{ fill: 'currentColor', fontSize: 12 }} className="text-muted-foreground" />
                <YAxis dataKey="name" type="category" width={80} tick={{ fill: 'currentColor', fontSize: 11 }} className="text-muted-foreground" />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Bar dataKey="value" fill={SERIES_COLORS[0]} name="Valor gasto" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartPanel>
      </div>

      <Card className="card-system overflow-hidden">
        <CardHeader className="border-b border-border px-4 py-4 sm:px-6">
          <CardTitle>Detalhamento por origem</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveDataView
            mobile={
              <DashboardOrigemMobileList
                ariaLabel="Detalhamento por origem"
                caption="Empenhado de planejado · saldo"
                actionLabel="ver atividades com saldo"
                emptyMessage="Nenhuma origem de recurso correspondente aos filtros foi encontrada."
                onSelect={handleRowClick}
                items={dadosPorOrigem.map((item) => ({
                  origem: item.origem,
                  percentual: item.percentual,
                  resumo: `${formatShortCurrency(item.empenhado)} de ${formatShortCurrency(item.planejado)}`,
                  detalhe: `saldo ${formatShortCurrency(item.saldo)}`,
                  detalheClassName: item.saldo >= 0 ? 'text-status-success' : 'text-status-error',
                }))}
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
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Saldo</TableHead>
                  <TableHead className="h-11 px-6 text-right text-xs font-semibold uppercase tracking-wider">Execução</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dadosPorOrigem.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 text-center italic text-muted-foreground">
                      Nenhuma origem de recurso correspondente aos filtros foi encontrada.
                    </TableCell>
                  </TableRow>
                ) : (
                  dadosPorOrigem.map((item, index) => (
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
                      <TableCell className={`px-4 py-4 text-right font-mono text-sm font-semibold ${item.saldo >= 0 ? 'text-status-success' : 'text-status-error'}`}>
                        {formatCurrency(item.saldo)}
                      </TableCell>
                      <TableCell className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Progress value={Math.min(item.percentual, 100)} className="h-2 w-16" />
                          <span className="w-12 text-right text-sm text-muted-foreground">{item.percentual.toFixed(0)}%</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
            }
          />
        </CardContent>
      </Card>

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
