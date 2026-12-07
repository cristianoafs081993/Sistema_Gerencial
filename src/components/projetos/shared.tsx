import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties, ComponentType, ReactNode } from 'react';

import { ChevronRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { META_SITUACAO_LABELS, SEMAFORO_LABELS, clampPercent, formatPercent, type MetaSituacao, type Semaforo } from '@/lib/projetos';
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

/** Cor de cada eixo (séries do design system Céu), usada em faixas, chips e barras. */
export const EIXO_CORES: Record<string, string> = {
  SIAGES: '#1E88E5',
  AMARES: '#F47230',
  SGCE: '#2E9E6A',
};

export function corDoEixo(codigo: string | null | undefined) {
  return (codigo && EIXO_CORES[codigo.toUpperCase()]) || '#00B7DC';
}

/** Fundo translúcido a partir de uma cor hex (ex.: chip do código da meta). */
export function corSuave(hex: string, alpha = 0.14) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const SEMAFORO_DOT: Record<Semaforo, string> = {
  verde: 'bg-success',
  amarelo: 'bg-warning',
  vermelho: 'bg-destructive',
  neutro: 'bg-info',
};

const SEMAFORO_BADGE: Record<Semaforo, 'success' | 'warning' | 'danger' | 'info'> = {
  verde: 'success',
  amarelo: 'warning',
  vermelho: 'danger',
  neutro: 'info',
};

export function SemaforoBadge({ value, className }: { value: Semaforo; className?: string }) {
  return (
    <Badge variant={SEMAFORO_BADGE[value]} className={cn('gap-1.5 whitespace-nowrap', className)}>
      <span className={cn('h-2 w-2 rounded-full', SEMAFORO_DOT[value])} aria-hidden />
      {SEMAFORO_LABELS[value]}
    </Badge>
  );
}

const SITUACAO_BADGE: Record<MetaSituacao, 'success' | 'warning' | 'danger' | 'brand' | 'info'> = {
  prevista: 'info',
  em_andamento: 'brand',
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
  info: 'bg-info',
  muted: 'bg-muted-foreground/40',
} as const;

export type BarTone = keyof typeof BAR_TONE;

/** Linha com rótulo, barra fina e valor; usada para físico, financeiro e tempo. */
export function ProgressRow({
  label,
  value,
  tone = 'primary',
  color,
  detail,
}: {
  label: ReactNode;
  value: number;
  tone?: BarTone;
  /** Cor hex que substitui o tom (ex.: cor do eixo). */
  color?: string;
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
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        style={color ? { backgroundColor: corSuave(color, 0.15) } : undefined}
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn('h-full rounded-full transition-all', !color && BAR_TONE[tone])}
          style={{
            width: `${pct}%`,
            ...(color ? { backgroundColor: color } : {}),
          }}
        />
      </div>
    </div>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  icon: Icon,
  color = '#1E88E5',
  onClick,
}: {
  label: string;
  /** Quando informado, o card vira botão (ex.: abrir o desembolso). */
  onClick?: () => void;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ComponentType<{ className?: string; style?: CSSProperties }>;
  color?: string;
}) {
  const conteudo = (
    <>
      <div className="flex items-center gap-2">
        {Icon ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ backgroundColor: corSuave(color) }}>
            <Icon className="h-3.5 w-3.5" style={{ color }} />
          </span>
        ) : null}
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{label}</p>
        {onClick ? <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
      </div>
      <p className="mt-1 whitespace-nowrap font-mono text-base font-semibold tabular-nums text-foreground sm:text-xl">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </>
  );
  const classe = 'rounded-xl border border-border border-t-[3px] bg-card p-3 sm:p-4';
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(classe, 'block w-full text-left transition-shadow hover:shadow-md')} style={{ borderTopColor: color }}>
        {conteudo}
      </button>
    );
  }
  return (
    <div className={classe} style={{ borderTopColor: color }}>
      {conteudo}
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
