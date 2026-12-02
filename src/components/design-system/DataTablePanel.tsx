import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { useIsMobile } from '@/hooks/use-mobile';

interface DataTablePanelProps {
  title?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  tableContainerClassName?: string;
  /**
   * Versão para celular (normalmente `MobileCardList` + `MobileDataCard`).
   * Quando informada, abaixo de 768px ela substitui a tabela e o painel perde a
   * moldura e o título/descrição, para os cards ocuparem a tela.
   */
  mobile?: ReactNode;
  /** Conteúdo exibido abaixo da lista em qualquer largura (ex.: paginação). */
  footer?: ReactNode;
  children: ReactNode;
}

export function DataTablePanel({
  title,
  description,
  actions,
  className,
  tableContainerClassName,
  mobile,
  footer,
  children,
}: DataTablePanelProps) {
  const isMobile = useIsMobile();
  const showMobile = isMobile && mobile !== undefined;

  return (
    <SectionPanel
      // No celular os cards já se explicam: título e descrição só ocupariam a tela.
      title={showMobile ? undefined : title}
      description={showMobile ? undefined : description}
      actions={actions}
      className={cn(
        'overflow-hidden',
        showMobile && 'overflow-visible border-0 bg-transparent p-0 shadow-none hover:shadow-none',
        className,
      )}
    >
      {showMobile ? mobile : <div className={cn('overflow-x-auto', tableContainerClassName)}>{children}</div>}
      {footer}
    </SectionPanel>
  );
}
