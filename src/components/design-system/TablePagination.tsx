import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MoreHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type TablePaginationProps = {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
  summary?: ReactNode;
  pageLabel?: ReactNode;
  className?: string;
};

function buildVisiblePages(currentPage: number, totalPages: number) {
  if (totalPages <= 3) {
    return {
      pages: Array.from({ length: totalPages }, (_, index) => index + 1),
      showLeadingEllipsis: false,
      showTrailingEllipsis: false,
    };
  }

  if (currentPage <= 2) {
    return {
      pages: [1, 2, 3],
      showLeadingEllipsis: false,
      showTrailingEllipsis: totalPages > 3,
    };
  }

  if (currentPage >= totalPages - 1) {
    return {
      pages: [totalPages - 2, totalPages - 1, totalPages],
      showLeadingEllipsis: totalPages > 3,
      showTrailingEllipsis: false,
    };
  }

  return {
    pages: [currentPage - 1, currentPage, currentPage + 1],
    showLeadingEllipsis: true,
    showTrailingEllipsis: true,
  };
}

function buildRangeLabels(page: number, pageSize: number, totalItems: number, totalPages: number) {
  if (totalItems <= 0) {
    return { compact: 'Nenhum registro', full: 'Nenhum registro' };
  }

  if (totalPages <= 1) {
    const label = `${totalItems} ${totalItems === 1 ? 'registro' : 'registros'}`;
    return { compact: label, full: label };
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);

  return {
    compact: `${start}–${end} de ${totalItems}`,
    full: `Mostrando ${start}–${end} de ${totalItems}`,
  };
}

export function TablePagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  pageSizeOptions = [10, 20, 50, 100],
  onPageSizeChange,
  summary,
  pageLabel,
  className,
}: TablePaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(page, 1), safeTotalPages);
  const hasMultiplePages = safeTotalPages > 1;
  const visible = buildVisiblePages(safePage, safeTotalPages);

  const minOption = pageSizeOptions.length > 0 ? Math.min(...pageSizeOptions) : 0;
  const showPageSize =
    typeof pageSize === 'number' &&
    Boolean(onPageSizeChange) &&
    (hasMultiplePages || typeof totalItems !== 'number' || totalItems > minOption);

  const autoRange =
    summary === undefined && typeof totalItems === 'number' && typeof pageSize === 'number'
      ? buildRangeLabels(safePage, pageSize, totalItems, safeTotalPages)
      : null;

  const hasSummary = summary !== undefined ? Boolean(summary) : Boolean(autoRange);

  return (
    <nav aria-label="Paginação da tabela" className={cn('table-pagination', className)}>
      {hasMultiplePages ? (
        <div className="flex w-full items-center justify-between gap-2 sm:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="table-pagination__nav-button table-pagination__mobile-nav-button"
            aria-label="Página anterior"
            onClick={() => onPageChange(safePage - 1)}
            disabled={safePage <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Anterior</span>
          </Button>

          <span className="table-pagination__mobile-indicator">
            {pageLabel ?? `${safePage} / ${safeTotalPages}`}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="table-pagination__nav-button table-pagination__mobile-nav-button"
            aria-label="Próxima página"
            onClick={() => onPageChange(safePage + 1)}
            disabled={safePage >= safeTotalPages}
          >
            <span>Próxima</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      ) : null}

      <div className="flex w-full min-w-0 items-center justify-between gap-3 sm:w-auto sm:justify-start">
        {hasSummary ? (
          <span className="table-pagination__summary truncate">
            {summary !== undefined ? (
              summary
            ) : (
              <>
                <span className="sm:hidden">{autoRange?.compact}</span>
                <span className="hidden sm:inline">{autoRange?.full}</span>
              </>
            )}
          </span>
        ) : (
          <span className="sm:hidden" />
        )}

        {showPageSize && onPageSizeChange ? (
          <div className="flex shrink-0 items-center gap-2.5">
            {hasSummary ? <div className="table-pagination__divider hidden sm:block" aria-hidden /> : null}
            <Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}>
              <SelectTrigger className="table-pagination__select" aria-label="Registros por página">
                <SelectValue placeholder={`${pageSize} / pág`} />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option} / pág
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {hasMultiplePages ? (
        <div className="hidden items-center gap-1.5 sm:flex sm:gap-2">
          {pageLabel ? <span className="table-pagination__label mr-1">{pageLabel}</span> : null}

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="table-pagination__nav-button"
            aria-label="Primeira página"
            onClick={() => onPageChange(1)}
            disabled={safePage <= 1}
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="table-pagination__nav-button"
            aria-label="Página anterior"
            onClick={() => onPageChange(safePage - 1)}
            disabled={safePage <= 1}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>

          <div className="flex items-center gap-1">
            {visible.showLeadingEllipsis ? (
              <span className="table-pagination__ellipsis" aria-hidden>
                <MoreHorizontal className="h-3.5 w-3.5" />
              </span>
            ) : null}

            {visible.pages.map((pageNumber) => (
              <Button
                key={pageNumber}
                type="button"
                variant={pageNumber === safePage ? 'default' : 'ghost'}
                size="icon-sm"
                aria-label={`Página ${pageNumber}`}
                aria-current={pageNumber === safePage ? 'page' : undefined}
                className={cn('table-pagination__page-chip', pageNumber === safePage && 'table-pagination__page-chip--active')}
                onClick={() => onPageChange(pageNumber)}
              >
                {pageNumber}
              </Button>
            ))}

            {visible.showTrailingEllipsis ? (
              <span className="table-pagination__ellipsis" aria-hidden>
                <MoreHorizontal className="h-3.5 w-3.5" />
              </span>
            ) : null}
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="table-pagination__nav-button"
            aria-label="Próxima página"
            onClick={() => onPageChange(safePage + 1)}
            disabled={safePage >= safeTotalPages}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="table-pagination__nav-button"
            aria-label="Última página"
            onClick={() => onPageChange(safeTotalPages)}
            disabled={safePage >= safeTotalPages}
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
