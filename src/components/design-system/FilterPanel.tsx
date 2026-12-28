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
  title,
  children,
  className,
  contentClassName,
  actions,
  footer,
}: FilterPanelProps) {
  const normalizedTitle = typeof title === 'string' ? title.trim() : '';
  const hasTitle = normalizedTitle.length > 0;
  const hasHeader = hasTitle || Boolean(actions);

  return (
    <Card className={cn('filter-panel', className)}>
      {hasHeader ? (
        <CardHeader className="filter-panel-header">
          <div className="flex items-center justify-between gap-3">
            {hasTitle ? (
              <CardTitle className="filter-title filter-title-custom">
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
      <CardContent className={cn('filter-content', !hasHeader && 'pt-3.5 max-sm:p-3', contentClassName)}>
        {children}
        {footer ? <div className="mt-3 pt-3 border-t border-border/50">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

