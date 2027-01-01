import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A content page inside the existing shell; the parent keeps its filtered list mounted. */
export function RecordDetailsPage({ children, backLabel, onBack, breadcrumb, backInHeader = false, flatOnMobile = false }: {
  children: ReactNode;
  backLabel: string;
  onBack: () => void;
  /** Trilha discreta no lugar do botão "Voltar": o item pai volta para a lista. */
  breadcrumb?: { parent: string; current: string };
  /** O próprio conteúdo traz o botão de voltar (ex.: seta ao lado do título); a página não desenha trilha nem botão. */
  backInHeader?: boolean;
  /** No celular, tira a moldura externa para o conteúdo não virar cartão dentro de cartão. */
  flatOnMobile?: boolean;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const returnTarget = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const scrollContainer = useRef(returnTarget.current?.closest('main'));
  const scrollTop = useRef(scrollContainer.current?.scrollTop ?? 0);
  useEffect(() => {
    backRef.current?.focus();
    const target = returnTarget.current;
    const container = scrollContainer.current;
    const top = scrollTop.current;
    return () => {
      requestAnimationFrame(() => {
        if (target?.isConnected && !target.closest('[hidden]')) {
          target.focus({ preventScroll: true });
          if (container) container.scrollTop = top;
        }
      });
    };
  }, []);
  return <section className="space-y-4" aria-label="Detalhes do registro">
    {backInHeader ? null : breadcrumb ? (
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <button
          ref={backRef}
          type="button"
          aria-label={backLabel}
          onClick={onBack}
          className="rounded-sm font-medium underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {breadcrumb.parent}
        </button>
        <ChevronRight className="h-3 w-3" aria-hidden="true" />
        <span aria-current="page" className="font-semibold text-foreground">{breadcrumb.current}</span>
      </nav>
    ) : (
      <Button ref={backRef} variant="ghost" onClick={onBack} className="gap-2">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />{backLabel}
      </Button>
    )}
    <div className={cn(
      'overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-sm',
      flatOnMobile && 'max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none',
    )}>
      {children}
    </div>
  </section>;
}
