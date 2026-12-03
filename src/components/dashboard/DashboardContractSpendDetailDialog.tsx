import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Search } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn, formatCurrency } from '@/lib/utils';
import {
  CONTRACT_SPEND_OTHERS_COLOR,
  type ContractSpendChart,
  type ContractSpendInvoiceDetail,
} from '@/utils/contractSpendChart';

type DashboardContractSpendDetailDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chart: ContractSpendChart;
  year: string;
  selectedMonthKey: string | 'all';
  onSelectMonthKey: (monthKey: string | 'all') => void;
};

type ScopeFilter = 'all' | 'highlighted' | 'others';

const EXECUTED_STATUSES = new Set(['pago', 'siafi apropriado']);

const normalizeText = (value?: string | null) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const formatDateBR = (value?: string | null) => {
  if (!value) return null;
  const trimmed = value.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00` : trimmed;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return trimmed.slice(0, 10);
  return format(parsed, 'dd/MM/yyyy');
};

export function DashboardContractSpendDetailDialog({
  open,
  onOpenChange,
  chart,
  year,
  selectedMonthKey,
  onSelectMonthKey,
}: DashboardContractSpendDetailDialogProps) {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSearch('');
      setScope('all');
    }
    onOpenChange(nextOpen);
  };

  const monthButtons = useMemo(
    () => chart.months.filter((month) => (chart.invoicesByMonth[month.monthKey]?.length ?? 0) > 0),
    [chart.months, chart.invoicesByMonth],
  );

  const allInvoices = useMemo(
    () =>
      Object.values(chart.invoicesByMonth)
        .flat()
        .sort(
          (a, b) =>
            b.valor - a.valor ||
            (b.dataEmissao ?? '').localeCompare(a.dataEmissao ?? '') ||
            a.faturaNome.localeCompare(b.faturaNome),
        ),
    [chart.invoicesByMonth],
  );

  const monthInvoices = useMemo(() => {
    if (selectedMonthKey === 'all') return allInvoices;
    return chart.invoicesByMonth[selectedMonthKey] ?? [];
  }, [allInvoices, chart.invoicesByMonth, selectedMonthKey]);

  const highlightedIds = useMemo(
    () => new Set(chart.series.map((serie) => serie.contratoId)),
    [chart.series],
  );

  const seriesColorById = useMemo(
    () => new Map(chart.series.map((serie) => [serie.contratoId, serie.color])),
    [chart.series],
  );

  const highlightedCount = useMemo(
    () => monthInvoices.filter((invoice) => highlightedIds.has(invoice.contratoId)).length,
    [monthInvoices, highlightedIds],
  );
  const othersCount = monthInvoices.length - highlightedCount;

  const filteredInvoices = useMemo(() => {
    const query = normalizeText(search);
    return monthInvoices.filter((invoice) => {
      if (scope === 'highlighted' && !highlightedIds.has(invoice.contratoId)) return false;
      if (scope === 'others' && highlightedIds.has(invoice.contratoId)) return false;
      if (!query) return true;
      const haystack = normalizeText(
        [
          invoice.faturaNome,
          invoice.fornecedor,
          invoice.contratoNumero,
          invoice.objeto ?? '',
          invoice.processo ?? '',
          invoice.empenhos.join(' '),
          invoice.informacaoComplementar ?? '',
          invoice.justificativa ?? '',
          invoice.situacao ?? '',
        ].join(' '),
      );
      return haystack.includes(query);
    });
  }, [monthInvoices, scope, highlightedIds, search]);

  const filteredTotal = useMemo(
    () => filteredInvoices.reduce((sum, invoice) => sum + invoice.valor, 0),
    [filteredInvoices],
  );

  const groupedContracts = useMemo(() => {
    const map = new Map<
      string,
      {
        contratoId: string;
        contratoNumero: string;
        fornecedor: string;
        objeto: string | null;
        color: string;
        total: number;
        invoices: ContractSpendInvoiceDetail[];
      }
    >();

    for (const invoice of filteredInvoices) {
      const group = map.get(invoice.contratoId) ?? {
        contratoId: invoice.contratoId,
        contratoNumero: invoice.contratoNumero,
        fornecedor: invoice.fornecedor,
        objeto: invoice.objeto,
        color: seriesColorById.get(invoice.contratoId) ?? CONTRACT_SPEND_OTHERS_COLOR,
        total: 0,
        invoices: [],
      };
      group.total += invoice.valor;
      group.invoices.push(invoice);
      map.set(invoice.contratoId, group);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.total - a.total || a.fornecedor.localeCompare(b.fornecedor),
    );
  }, [filteredInvoices, seriesColorById]);

  const selectedMonthLabel =
    selectedMonthKey === 'all'
      ? null
      : chart.invoicesByMonth[selectedMonthKey]?.[0]?.monthLabel ?? selectedMonthKey;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden">
        <DialogHeader className="min-w-0 pr-6">
          <DialogTitle>
            {selectedMonthLabel ? `Faturas — ${selectedMonthLabel}` : `Faturas emitidas em ${year}`}
          </DialogTitle>
          <DialogDescription>
            {`${filteredInvoices.length} ${filteredInvoices.length === 1 ? 'fatura' : 'faturas'} · Total ${formatCurrency(filteredTotal)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden">
          {monthButtons.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Selecionar mês">
              <Button
                type="button"
                size="sm"
                variant={selectedMonthKey === 'all' ? 'secondary' : 'ghost'}
                className="h-7 px-2.5 text-xs"
                onClick={() => onSelectMonthKey('all')}
              >
                Todos ({allInvoices.length})
              </Button>
              {monthButtons.map((month) => (
                <Button
                  key={month.monthKey}
                  type="button"
                  size="sm"
                  variant={selectedMonthKey === month.monthKey ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs capitalize"
                  onClick={() => onSelectMonthKey(month.monthKey)}
                >
                  {month.name}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por fatura, fornecedor, contrato, processo ou observação..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={scope === 'all' ? 'secondary' : 'ghost'}
              className="h-7 text-xs"
              onClick={() => setScope('all')}
            >
              Todas ({monthInvoices.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === 'highlighted' ? 'secondary' : 'ghost'}
              className="h-7 text-xs"
              onClick={() => setScope('highlighted')}
            >
              Em destaque ({highlightedCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === 'others' ? 'secondary' : 'ghost'}
              className="h-7 text-xs"
              onClick={() => setScope('others')}
            >
              Outros ({othersCount})
            </Button>
          </div>

          <div className="min-w-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden pr-1">
            {groupedContracts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                Nenhuma fatura encontrada para os filtros selecionados.
              </p>
            ) : (
              groupedContracts.map((group) => {
                const showObjeto = Boolean(group.objeto && group.objeto !== group.fornecedor);
                return (
                  <div key={group.contratoId} className="min-w-0 overflow-hidden rounded-xl border border-border">
                    <div className="flex min-w-0 items-start justify-between gap-3 border-b border-border bg-muted/40 px-3.5 py-2.5">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: group.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-foreground">{group.fornecedor}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{group.contratoNumero}</p>
                          {showObjeto ? (
                            <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-muted-foreground">
                              {group.objeto}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-foreground">
                        {formatCurrency(group.total)}
                      </span>
                    </div>

                    <ul className="divide-y divide-border bg-card">
                      {group.invoices.map((invoice) => {
                        const executed = EXECUTED_STATUSES.has(normalizeText(invoice.situacao));
                        const notes = Array.from(
                          new Set(
                            [invoice.informacaoComplementar, invoice.justificativa].filter(
                              (value): value is string => Boolean(value),
                            ),
                          ),
                        );
                        const emissaoBR = formatDateBR(invoice.dataEmissao);
                        const pagamentoBR = formatDateBR(invoice.dataPagamento);
                        const showBruto =
                          invoice.valorBruto != null && Math.abs(invoice.valorBruto - invoice.valor) >= 0.01;

                        return (
                          <li key={invoice.id} className="flex min-w-0 items-start justify-between gap-3 px-3.5 py-2.5">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-foreground">{invoice.faturaNome}</span>
                                {invoice.situacao ? (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'h-5 rounded-full px-2 text-[10px] font-semibold',
                                      executed
                                        ? 'border-status-success/30 bg-status-success/10 text-status-success'
                                        : 'border-status-warning/40 bg-status-warning/10 text-status-warning',
                                    )}
                                  >
                                    {invoice.situacao}
                                  </Badge>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                {emissaoBR ? <span>Emissão {emissaoBR}</span> : null}
                                {invoice.referencia ? <span>Ref. {invoice.referencia}</span> : null}
                                {pagamentoBR ? <span>Pag. {pagamentoBR}</span> : null}
                                {invoice.processo ? (
                                  <span className="font-mono">Proc. {invoice.processo}</span>
                                ) : null}
                                {invoice.empenhos.length > 0 ? (
                                  <span className="font-mono">NE {invoice.empenhos.join(', ')}</span>
                                ) : null}
                              </div>

                              {notes.length > 0 ? (
                                <p className="break-words text-[11px] text-text-secondary">{notes.join(' · ')}</p>
                              ) : null}
                            </div>

                            <div className="shrink-0 text-right">
                              <p className="font-mono text-xs font-bold tabular-nums text-foreground">
                                {formatCurrency(invoice.valor)}
                              </p>
                              {showBruto ? (
                                <p className="font-mono text-[10px] tabular-nums text-muted-foreground">
                                  Bruto {formatCurrency(invoice.valorBruto!)}
                                </p>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
