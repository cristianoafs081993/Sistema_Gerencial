import { createContext, Fragment, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

export type PageBreadcrumbItem = { label: string; to?: string };

type HeaderBreadcrumbRegistry = {
  setItems: (items: PageBreadcrumbItem[] | null) => void;
};

const HeaderBreadcrumbContext = createContext<HeaderBreadcrumbRegistry | null>(null);

/**
 * Usado pelo Layout para receber a trilha declarada por `<PageBreadcrumb />` nas telas
 * internas, exibindo a trilha completa no cabeçalho global sem duplicá-la no corpo da página.
 */
export function useHeaderBreadcrumbRegistry() {
  const [items, setItems] = useState<PageBreadcrumbItem[] | null>(null);
  const [registry] = useState<HeaderBreadcrumbRegistry>(() => ({
    setItems,
  }));

  return {
    items,
    registry,
    Provider: HeaderBreadcrumbContext.Provider,
  };
}

/**
 * Trilha de navegação das telas internas (detalhe dentro de outra tela).
 * Quando montada dentro do `Layout` (sem `alwaysVisible`), promove seus itens para
 * a trilha única do cabeçalho global, evitando duplicação. Com `alwaysVisible`
 * (ex.: `CampusConsultaTrail` da PROAD) ou em testes isolados fora do `Layout`,
 * renderiza inline no corpo da página.
 */
export function PageBreadcrumb({
  items,
  alwaysVisible = false,
}: {
  items: PageBreadcrumbItem[];
  alwaysVisible?: boolean;
}) {
  const inRouter = useInRouterContext();
  const headerRegistry = useContext(HeaderBreadcrumbContext);
  const shouldHoistToHeader = Boolean(headerRegistry) && !alwaysVisible;
  const serializedItems = JSON.stringify(items);

  useLayoutEffect(() => {
    if (!shouldHoistToHeader || !headerRegistry) return;
    headerRegistry.setItems(items);
    return () => {
      headerRegistry.setItems(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldHoistToHeader, headerRegistry, serializedItems]);

  if (shouldHoistToHeader) {
    return null;
  }

  return (
    <Breadcrumb className={alwaysVisible ? undefined : 'hidden sm:block'}>
      <BreadcrumbList>
        {items.map((item, idx) => (
          <Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {item.to ? (
                <BreadcrumbLink asChild>
                  {inRouter ? <Link to={item.to}>{item.label}</Link> : <a href={item.to}>{item.label}</a>}
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{item.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
