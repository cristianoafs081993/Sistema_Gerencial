import type { ReactNode } from 'react';
import { formatPercentTruncado } from '@/utils/percentFormat';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DashboardOrigemMobileItem = {
  origem: string;
  /** Percentual exibido à direita e na barra (execução ou liquidação). */
  percentual: number;
  /** Linha principal abaixo da barra, ex.: "R$ 1,2 mi de R$ 2,3 mi". */
  resumo: ReactNode;
  /** Valor de apoio, ex.: saldo, com cor própria. */
  detalhe?: ReactNode;
  detalheClassName?: string;
};

/**
 * Lista compacta das tabelas "por origem" do dashboard no celular: uma linha por
 * PTRES com o percentual, uma barra fina e os valores em duas linhas curtas,
 * no lugar de uma tabela de 5 colunas que só cabia com rolagem lateral.
 */
export function DashboardOrigemMobileList({
  items,
  emptyMessage,
  onSelect,
  ariaLabel,
  actionLabel,
  caption,
  summary,
}: {
  items: DashboardOrigemMobileItem[];
  emptyMessage: string;
  onSelect: (origem: string) => void;
  ariaLabel: string;
  /** Texto para leitores de tela, ex.: "ver atividades". */
  actionLabel: string;
  /** Legenda curta do que cada linha mostra, ex.: "Empenhado de planejado · saldo". */
  caption?: string;
  /** Linha de soma exibida após a lista sem interferir na contagem de origens. */
  summary?: DashboardOrigemMobileItem;
}) {
  if (items.length === 0) {
    return <p className="px-4 py-8 text-center text-sm italic text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <div>
      {caption ? <p className="border-b border-border bg-muted/50 px-4 py-2 text-[11px] font-medium text-muted-foreground">{caption}</p> : null}
    <ul className="divide-y divide-border" aria-label={ariaLabel}>
      {items.map((item) => (
        <li key={item.origem}>
          <button
            type="button"
            onClick={() => onSelect(item.origem)}
            aria-label={`Origem ${item.origem}: ${actionLabel}`}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60 focus-visible:bg-accent focus-visible:outline-none"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">{item.origem}</span>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">{formatPercentTruncado(item.percentual, 0)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.max(0, Math.min(item.percentual, 100))}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs">
                <span className="min-w-0 truncate tabular-nums text-text-secondary">{item.resumo}</span>
                {item.detalhe ? (
                  <span className={cn('shrink-0 font-semibold tabular-nums', item.detalheClassName)}>{item.detalhe}</span>
                ) : null}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
    {summary ? (
      <div className="border-t border-border bg-muted/60 px-4 py-3" data-testid="origem-mobile-total">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-bold text-foreground">{summary.origem}</span>
          <span className="text-xs font-bold tabular-nums text-foreground">{formatPercentTruncado(summary.percentual, 0)}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.max(0, Math.min(summary.percentual, 100))}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-medium tabular-nums text-text-secondary">{summary.resumo}</span>
          {summary.detalhe ? (
            <span className={cn('shrink-0 font-bold tabular-nums', summary.detalheClassName)}>{summary.detalhe}</span>
          ) : null}
        </div>
      </div>
    ) : null}
    </div>
  );
}

const shortCurrency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** "R$ 2,3 mi", "R$ 559,3 mil": cabe duas cifras na mesma linha do celular. */
export const formatShortCurrency = (value: number) =>
  shortCurrency.format(Number.isFinite(value) && Math.abs(value) < 0.005 ? 0 : value).replace(/\u00a0/g, ' ');
