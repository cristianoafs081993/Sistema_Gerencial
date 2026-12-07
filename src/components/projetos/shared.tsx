import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  META_SITUACAO_LABELS,
  SEMAFORO_LABELS,
  clampPercent,
  formatPercent,
  type MetaSituacao,
  type Semaforo,
} from '@/lib/projetos';
import { carregarPrograma, PROGRAMA_PADRAO } from '@/services/projetos';

export const programaQueryKey = (codigo: string) => ['projetos', 'programa', codigo] as const;

export function useProgramaQuery(codigo: string = PROGRAMA_PADRAO) {
  return useQuery({
    queryKey: programaQueryKey(codigo),
    queryFn: () => carregarPrograma(codigo),
    staleTime: 60_000,
  });
}

export function useInvalidatePrograma(codigo: string = PROGRAMA_PADRAO) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: programaQueryKey(codigo) });
}

const SEMAFORO_DOT: Record<Semaforo, string> = {
  verde: 'bg-success',
  amarelo: 'bg-warning',
  vermelho: 'bg-destructive',
  neutro: 'bg-muted-foreground/50',
};

const SEMAFORO_BADGE: Record<Semaforo, 'success' | 'warning' | 'danger' | 'default'> = {
  verde: 'success',
  amarelo: 'warning',
  vermelho: 'danger',
  neutro: 'default',
};

export function SemaforoBadge({ value, className }: { value: Semaforo; className?: string }) {
  return (
    <Badge variant={SEMAFORO_BADGE[value]} className={cn('gap-1.5 whitespace-nowrap', className)}>
      <span className={cn('h-2 w-2 rounded-full', SEMAFORO_DOT[value])} aria-hidden />
      {SEMAFORO_LABELS[value]}
    </Badge>
  );
}

const SITUACAO_BADGE: Record<MetaSituacao, 'success' | 'warning' | 'danger' | 'default' | 'info'> = {
  prevista: 'default',
  em_andamento: 'info',
  atrasada: 'danger',
  concluida: 'success',
  suspensa: 'warning',
};

export function SituacaoBadge({ value }: { value: MetaSituacao }) {
  return (
    <Badge variant={SITUACAO_BADGE[value]} className="whitespace-nowrap">
      {META_SITUACAO_LABELS[value]}
    </Badge>
  );
}

const BAR_TONE = {
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  muted: 'bg-muted-foreground/40',
} as const;

export type BarTone = keyof typeof BAR_TONE;

/** Linha com rótulo, barra fina e valor; usada para físico, financeiro e tempo. */
export function ProgressRow({
  label,
  value,
  tone = 'primary',
  detail,
}: {
  label: ReactNode;
  value: number;
  tone?: BarTone;
  detail?: ReactNode;
}) {
  const pct = clampPercent(value);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-foreground">
          {formatPercent(pct)}
          {detail ? <span className="ml-1 font-sans font-normal text-muted-foreground">{detail}</span> : null}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full transition-all', BAR_TONE[tone])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function KpiTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 whitespace-nowrap font-mono text-base font-semibold tabular-nums text-foreground sm:text-xl">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
