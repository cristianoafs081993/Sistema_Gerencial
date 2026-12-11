import { Fragment } from 'react';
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

/**
 * Trilha de navegação das telas internas (detalhe dentro de outra tela). Aparece só a partir de 640px:
 * no celular o voltar do próprio aparelho já cumpre esse papel. Com `alwaysVisible` aparece também no
 * celular (ex.: consulta de um campus pela PROAD, em que a trilha é o único aviso de onde se está).
 */
export function PageBreadcrumb({ items, alwaysVisible = false }: { items: PageBreadcrumbItem[]; alwaysVisible?: boolean }) {
  // Fora de um Router (testes isolados) usa <a> simples.
  const inRouter = useInRouterContext();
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
