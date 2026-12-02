import type { KeyboardEvent, ReactNode } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

/**
 * Padrão mobile first para telas de listagem.
 *
 * No celular (< 768px) renderiza apenas `mobile` (normalmente uma `MobileCardList`
 * com `MobileDataCard`); a partir do tablet renderiza apenas `table`.
 * Só um dos dois entra no DOM, para não duplicar textos, foco e leitores de tela.
 */
export function ResponsiveDataView({ table, mobile }: { table: ReactNode; mobile: ReactNode }) {
  const isMobile = useIsMobile();
  return <>{isMobile ? mobile : table}</>;
}

export interface MobileDataField {
  label: string;
  value: ReactNode;
  /** Ocupa a linha inteira do grid de detalhes. */
  full?: boolean;
}

interface MobileDataCardProps {
  /** Identificador principal (número do empenho, documento, PTRES...). */
  title: ReactNode;
  /** Linha logo abaixo do título (favorecido, processo...). */
  subtitle?: ReactNode;
  /** Linha pequena acima do título (data, situação...). */
  eyebrow?: ReactNode;
  /** Badges ao lado da linha superior. */
  badges?: ReactNode;
  /** Valor em destaque, alinhado à direita do título. */
  value?: ReactNode;
  valueLabel?: ReactNode;
  valueClassName?: string;
  description?: ReactNode;
  fields?: MobileDataField[];
  /** Ações compactas no canto superior direito (favoritar, ver...). */
  actions?: ReactNode;
  footer?: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

export function MobileDataCard({
  title,
  subtitle,
  eyebrow,
  badges,
  value,
  valueLabel,
  valueClassName,
  description,
  fields,
  actions,
  footer,
  onClick,
  ariaLabel,
  className,
}: MobileDataCardProps) {
  const interactive = typeof onClick === 'function';
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!interactive || event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick?.();
    }
  };
  const visibleFields = (fields ?? []).filter((field) => field.value !== null && field.value !== undefined && field.value !== '');

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      data-testid="mobile-data-card"
      className={cn(
        'mobile-data-card rounded-xl border border-border bg-card p-3.5 text-left shadow-xs',
        interactive && 'cursor-pointer transition-colors active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {(eyebrow || badges || actions) && (
        <div className="mb-1.5 flex min-h-[20px] items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {eyebrow ? <span className="whitespace-nowrap">{eyebrow}</span> : null}
            {badges}
          </div>
          {actions ? (
            <div className="-my-1.5 -mr-1.5 flex shrink-0 items-center" onClick={(event) => event.stopPropagation()}>
              {actions}
            </div>
          ) : null}
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-semibold leading-snug text-foreground">{title}</div>
          {subtitle ? <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{subtitle}</div> : null}
        </div>
        {value !== undefined && value !== null ? (
          <div className="shrink-0 text-right">
            {valueLabel ? (
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{valueLabel}</div>
            ) : null}
            <div className={cn('whitespace-nowrap font-data text-base font-bold tabular-nums text-foreground', valueClassName)}>
              {value}
            </div>
          </div>
        ) : null}
      </div>

      {description ? <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-text-secondary">{description}</p> : null}

      {visibleFields.length > 0 ? (
        <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/60 pt-2.5">
          {visibleFields.map((field) => (
            <div key={field.label} className={cn('min-w-0', field.full && 'col-span-2')}>
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{field.label}</dt>
              <dd className="mt-0.5 truncate text-xs font-medium tabular-nums text-foreground">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {footer ? <div className="mt-2.5 border-t border-border/60 pt-2.5">{footer}</div> : null}
    </div>
  );
}

interface MobileCardListProps {
  isLoading?: boolean;
  isEmpty?: boolean;
  empty?: ReactNode;
  loadingCount?: number;
  className?: string;
  children?: ReactNode;
}

export function MobileCardList({
  isLoading = false,
  isEmpty = false,
  empty = 'Nenhum registro encontrado.',
  loadingCount = 4,
  className,
  children,
}: MobileCardListProps) {
  if (isLoading) {
    return (
      <div className={cn('space-y-2.5', className)} aria-busy="true">
        {Array.from({ length: loadingCount }).map((_, index) => (
          <div key={index} className="rounded-xl border border-border bg-card p-3.5">
            <Skeleton className="h-3 w-20" />
            <div className="mt-2 flex justify-between gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="mt-3 h-3 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className={cn('rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground', className)}>
        {empty}
      </div>
    );
  }

  return (
    <div className={cn('space-y-2.5', className)}>
      {children}
    </div>
  );
}

export interface MobileSortOption {
  value: string;
  label: string;
}

interface MobileSortControlProps {
  options: MobileSortOption[];
  value: string | null | undefined;
  direction: 'asc' | 'desc';
  onValueChange: (value: string) => void;
  onDirectionChange: (direction: 'asc' | 'desc') => void;
  className?: string;
}

/** Ordenação acessível no celular, onde não há cabeçalho de tabela para clicar. */
export function MobileSortControl({
  options,
  value,
  direction,
  onValueChange,
  onDirectionChange,
  className,
}: MobileSortControlProps) {
  const nextDirection = direction === 'asc' ? 'desc' : 'asc';
  return (
    <div className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <Select value={value ?? ''} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Ordenar por" className="h-9 min-w-0 flex-1 text-xs">
          <span className="mr-1 shrink-0 text-muted-foreground">Ordenar:</span>
          <SelectValue placeholder="Padrão" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-9 w-9 shrink-0"
        aria-label={direction === 'asc' ? 'Ordem crescente. Inverter para decrescente' : 'Ordem decrescente. Inverter para crescente'}
        onClick={() => onDirectionChange(nextDirection)}
        disabled={!value}
      >
        {direction === 'asc' ? <ArrowUpNarrowWide className="h-4 w-4" /> : <ArrowDownWideNarrow className="h-4 w-4" />}
      </Button>
    </div>
  );
}
