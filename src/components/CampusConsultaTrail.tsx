import { useLocation } from 'react-router-dom';

import { findScreenForPath } from '@/components/design-system/PageHeader';
import { PageBreadcrumb, type PageBreadcrumbItem } from '@/components/design-system/PageBreadcrumb';
import { getPainelCampusUasg, useCampusConsulta } from '@/contexts/CampusConsultaContext';
import { isReitoriaUasg } from '@/lib/reitoriaProadScope';

/**
 * Trilha da consulta de um campus pela PROAD: "PROAD › Natal - Central › Empenhos".
 * O primeiro item volta ao painel da PROAD (e encerra a consulta); o segundo volta ao painel do campus.
 */
export function CampusConsultaTrail() {
  const { pathname } = useLocation();
  const { campus, campusProprio } = useCampusConsulta();
  if (!campus) return null;

  const origem = !campusProprio || isReitoriaUasg(campusProprio.codigo) ? 'PROAD' : campusProprio.nome;
  const painelCampus = `/painel-campus/${campus.codigo}`;
  const noPainel = Boolean(getPainelCampusUasg(pathname));
  const tela = noPainel ? null : findScreenForPath(pathname)?.name ?? null;

  const items: PageBreadcrumbItem[] = [
    { label: origem, to: '/' },
    tela ? { label: campus.nome, to: painelCampus } : { label: campus.nome },
    ...(tela ? [{ label: tela }] : []),
  ];

  return (
    <div data-testid="campus-consulta-trilha" className="mb-4">
      <PageBreadcrumb items={items} alwaysVisible />
    </div>
  );
}
