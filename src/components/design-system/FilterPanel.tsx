import type { ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface FilterPanelProps {
  title?: string | null;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  actions?: ReactNode;
  footer?: ReactNode;
}

export function FilterPanel({
  title = 'Filtros',
  children,
  className,
  contentClassName,
  actions,
  footer,
}: FilterPanelProps) {
  const normalizedTitle = typeof title === 'string' ? title.trim() : '';
  const hasTitle = normalizedTitle.length > 0;
  const hasHeader = hasTitle || Boolean(actions);
  const isDefaultTitle = normalizedTitle.toLowerCase() === 'filtros';
  // No celular o título padrão "Filtros" só ocupa espaço: os próprios campos já dizem o que são.
  const hideHeaderOnMobile = isDefaultTitle && !actions;

  return (
    <Card className={cn('filter-panel', className)}>
      {hasHeader ? (
        <CardHeader className={cn('filter-panel-header', hideHeaderOnMobile && 'hidden sm:flex')}>
          <div className="flex items-center justify-between gap-3">
            {hasTitle ? (
              <CardTitle className={cn('filter-title', !isDefaultTitle && 'filter-title-custom')}>
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {normalizedTitle}
              </CardTitle>
            ) : (
              <div />
            )}
            {actions ? <div className="shrink-0">{actions}</div> : null}
          </div>
        </CardHeader>
      ) : null}
      <CardContent className={cn('filter-content', !hasHeader && 'pt-6', (!hasHeader || hideHeaderOnMobile) && 'max-sm:p-3', contentClassName)}>
        {children}
        {footer ? <div className="mt-3 pt-3 border-t border-border/50">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

