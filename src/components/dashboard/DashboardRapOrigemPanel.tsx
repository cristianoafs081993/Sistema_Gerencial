import { useState } from 'react';
import { formatPercentTruncado } from '@/utils/percentFormat';
import { ResponsiveDataView } from '@/components/design-system/ResponsiveDataView';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, normalizeCurrencyZero } from '@/lib/utils';
import type { Atividade, Empenho } from '@/types';
import { DashboardOrigemMobileList, formatShortCurrency } from './DashboardOrigemMobileList';
import { DashboardRapOrigemEmpenhosModal } from './DashboardRapOrigemEmpenhosModal';

export type RapResumo = {
  origem: string;
  baseVigente: number;
  liquidadoNoAno: number;
  saldoAtual: number;
  percentual: number;
};

type DashboardRapOrigemPanelProps = {
  dadosRapPorOrigem: RapResumo[];
  empenhosRap?: Empenho[];
  rapReferenceYear?: number;
  atividades?: Atividade[];
  onSaveEmpenho?: (updated: Empenho) => Promise<void> | void;
};

/**
 * "RAP por origem de recurso": usada na aba RAP e logo abaixo de "Detalhamento por
 * origem" na aba Orçamento. Tabela no tablet/desktop, lista compacta no celular;
 * tocar na origem abre os empenhos com saldo.
 */
export function DashboardRapOrigemPanel({
  dadosRapPorOrigem,
  empenhosRap = [],
  rapReferenceYear = new Date().getFullYear(),
  atividades = [],
  onSaveEmpenho,
}: DashboardRapOrigemPanelProps) {
  const [selectedOrigem, setSelectedOrigem] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleRowClick = (origem: string) => {
    setSelectedOrigem(origem);
    setIsModalOpen(true);
  };

  const sortedDadosRapPorOrigem = [...dadosRapPorOrigem].sort((a, b) => {
    const saldoDiff = normalizeCurrencyZero(b.saldoAtual) - normalizeCurrencyZero(a.saldoAtual);
    return saldoDiff !== 0 ? saldoDiff : b.baseVigente - a.baseVigente || a.origem.localeCompare(b.origem);
  });
  const totalRapBaseVigente = sortedDadosRapPorOrigem.reduce((sum, item) => sum + item.baseVigente, 0);
  const totalRapLiquidadoNoAno = sortedDadosRapPorOrigem.reduce((sum, item) => sum + item.liquidadoNoAno, 0);
  const totalRapSaldoAtual = normalizeCurrencyZero(sortedDadosRapPorOrigem.reduce((sum, item) => sum + item.saldoAtual, 0));
  const totalRapPercentual = totalRapBaseVigente > 0 ? (totalRapLiquidadoNoAno / totalRapBaseVigente) * 100 : 0;

  return (
    <>
      <Card className="card-system overflow-hidden" role="region" aria-label="RAP por origem de recurso">
        <CardContent className="p-0">
          <ResponsiveDataView
            mobile={
              <DashboardOrigemMobileList
                ariaLabel="RAP por origem de recurso"
                caption="Liquidado no ano de inscrito/reinscrito · saldo"
                actionLabel="ver empenhos com saldo"
                emptyMessage="Nenhum RAP correspondente aos filtros foi encontrado."
                onSelect={handleRowClick}
                items={sortedDadosRapPorOrigem.map((item) => {
                  const saldoAtual = normalizeCurrencyZero(item.saldoAtual);
                  return {
                    origem: item.origem,
                    percentual: item.percentual,
                    resumo: `${formatShortCurrency(item.liquidadoNoAno)} de ${formatShortCurrency(item.baseVigente)}`,
                    detalhe: `saldo ${formatShortCurrency(saldoAtual)}`,
                    detalheClassName: saldoAtual >= 0 ? 'text-status-success' : 'text-status-error',
                  };
                })}
                summary={
                  sortedDadosRapPorOrigem.length > 0
                    ? {
                        origem: 'Total',
                        percentual: totalRapPercentual,
                        resumo: `${formatShortCurrency(totalRapLiquidadoNoAno)} de ${formatShortCurrency(totalRapBaseVigente)}`,
                        detalhe: `saldo ${formatShortCurrency(totalRapSaldoAtual)}`,
                        detalheClassName: totalRapSaldoAtual >= 0 ? 'text-status-success' : 'text-status-error',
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
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Inscrito / Reinscrito</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Liquidado no Ano</TableHead>
                  <TableHead className="h-11 px-4 text-right text-xs font-semibold uppercase tracking-wider">Saldo Atual</TableHead>
                  <TableHead className="h-11 px-6 text-right text-xs font-semibold uppercase tracking-wider">Taxa de Liquidação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedDadosRapPorOrigem.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 text-center italic text-muted-foreground">
                      Nenhum RAP correspondente aos filtros foi encontrado.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedDadosRapPorOrigem.map((item, index) => {
                    const saldoAtual = normalizeCurrencyZero(item.saldoAtual);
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
                      title={`Clique para ver os empenhos com saldo da origem ${item.origem}`}
                    >
                      <TableCell className="px-6 py-4 text-sm font-medium">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-text-primary group-hover:text-primary transition-colors">
                            {item.origem}
                          </span>
                          <span className="text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 font-normal">
                            (ver empenhos)
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-4 text-right font-mono text-sm">{formatCurrency(item.baseVigente)}</TableCell>
                      <TableCell className="px-4 py-4 text-right font-mono text-sm">{formatCurrency(item.liquidadoNoAno)}</TableCell>
                      <TableCell className={`px-4 py-4 text-right font-mono text-sm font-semibold ${saldoAtual >= 0 ? 'text-status-success' : 'text-status-error'}`}>
                        {formatCurrency(saldoAtual)}
                      </TableCell>
                      <TableCell className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Progress value={Math.min(item.percentual, 100)} className="h-2 w-16" />
                          <span className="w-12 text-right text-sm text-muted-foreground">{formatPercentTruncado(item.percentual, 0)}</span>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })
                )}
              </TableBody>
              {sortedDadosRapPorOrigem.length > 0 ? (
                <TableFooter className="border-t border-border bg-muted/60">
                  <TableRow className="hover:bg-transparent">
                    <TableCell className="px-6 py-3.5 text-sm font-bold text-text-primary">Total</TableCell>
                    <TableCell className="px-4 py-3.5 text-right font-mono text-sm font-bold">{formatCurrency(totalRapBaseVigente)}</TableCell>
                    <TableCell className="px-4 py-3.5 text-right font-mono text-sm font-bold">{formatCurrency(totalRapLiquidadoNoAno)}</TableCell>
                    <TableCell className={`px-4 py-3.5 text-right font-mono text-sm font-bold ${totalRapSaldoAtual >= 0 ? 'text-status-success' : 'text-status-error'}`}>
                      {formatCurrency(totalRapSaldoAtual)}
                    </TableCell>
                    <TableCell className="px-6 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Progress value={Math.min(totalRapPercentual, 100)} className="h-2 w-16" />
                        <span className="w-12 text-right text-sm font-semibold text-foreground">{formatPercentTruncado(totalRapPercentual, 0)}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
          </div>
            }
          />
        </CardContent>
      </Card>


      <DashboardRapOrigemEmpenhosModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        origem={selectedOrigem}
        empenhos={empenhosRap}
        rapReferenceYear={rapReferenceYear}
        atividades={atividades}
        onSaveEmpenho={onSaveEmpenho}
      />
    </>
  );
}
