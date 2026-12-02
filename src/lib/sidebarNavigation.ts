import type { ComponentType } from 'react';
import {
  Banknote,
  Clock3,
  FileStack,
  FileText,
  Landmark,
  ScrollText,
  Settings2,
  UtensilsCrossed,
  Warehouse,
  Zap,
} from 'lucide-react';

import { appScreenGroups, appScreens, getScreenForPath, type AppScreenGroupId } from '@/lib/appScreens';

type IconComponent = ComponentType<{ className?: string }>;

export type NavigationLeaf = {
  name: string;
  href: string;
  screenId: string;
  icon?: IconComponent;
};

export type NavigationItem = NavigationLeaf & {
  children?: NavigationLeaf[];
};

export type NavigationSection = {
  id: string;
  title: string;
  icon: IconComponent;
  items: NavigationItem[];
};

const groupIcons: Record<AppScreenGroupId, IconComponent> = {
  orcamentario: Landmark,
  financeiro: Banknote,
  contratos: FileStack,
  licitacoes: ScrollText,
  energia: Zap,
  operacoes: Warehouse,
  refeitorio: UtensilsCrossed,
  documentos: FileText,
  automacoes: Clock3,
  administracao: Settings2,
};

const nestedNavigation: Record<string, NavigationLeaf[]> = {
  planejamento: [
    { name: 'Campus', href: '/planejamento/campus', screenId: 'planejamento-campus' },
    { name: 'Sistêmico', href: '/planejamento/sistemico', screenId: 'planejamento-sistemico' },
    { name: 'Emendas parlamentares', href: '/planejamento/emendas-parlamentares', screenId: 'planejamento-emendas' },
  ],
  'editor-documentos': [
    { name: 'Despacho de Liquidação', href: '/editor-documentos/despacho-liquidacao', screenId: 'editor-documentos-despacho' },
    { name: 'ETP — Serviços Contínuos', href: '/editor-documentos/estudo-tecnico-preliminar-servicos-continuos', screenId: 'editor-documentos-etp' },
    { name: 'Mapa de Risco', href: '/editor-documentos/mapa-riscos-licitacao', screenId: 'editor-documentos-mapa-riscos' },
    { name: 'Termo de Referência', href: '/editor-documentos/termo-referencia-compras', screenId: 'editor-documentos-termo' },
    { name: 'Contrato de Serviço IFRN', href: '/editor-documentos/contrato-servico-ifrn', screenId: 'editor-documentos-contrato' },
  ],
  'pesquisa-precos': [
    { name: 'Cotações', href: '/pesquisa-precos', screenId: 'pesquisa-precos' },
    { name: 'Cadastro de Fornecedores', href: '/cadastro-fornecedores', screenId: 'cadastro-fornecedores' },
    { name: 'Capacitação EAD', href: '/pesquisa-precos/ead', screenId: 'pesquisa-precos-ead' },
  ],
};

/**
 * Reagrupamento feito só no menu lateral: os grupos de `appScreens` continuam
 * os mesmos para permissões, cabeçalho de página e Command Palette.
 * - `folded`: o grupo vira um item com submenu dentro de outro grupo.
 * - `appended`: os itens do grupo passam para o fim de outro grupo.
 */
const navigationGroupMerges: Partial<Record<AppScreenGroupId, { into: AppScreenGroupId; mode: 'folded' | 'appended'; href?: string }>> = {
  refeitorio: { into: 'operacoes', mode: 'folded', href: '/refeitorio' },
  energia: { into: 'operacoes', mode: 'folded', href: '/energia' },
  automacoes: { into: 'administracao', mode: 'appended' },
};

/** Telas que continuam existindo (rota e permissões), mas saem do menu lateral. */
const hiddenFromSidebar = new Set(['almoxarifado']);

function buildGroupItems(groupId: AppScreenGroupId, canAccessScreen: (screenId: string) => boolean): NavigationItem[] {
  return appScreens
    .filter((screen) => screen.groupId === groupId && !screen.hiddenFromNavigation && !hiddenFromSidebar.has(screen.id) && canAccessScreen(screen.id))
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((screen) => ({
      name: screen.name,
      href: screen.path,
      screenId: screen.id,
      icon: screen.icon,
      children: nestedNavigation[screen.id]?.filter((child) => canAccessScreen(child.screenId)),
    }));
}

export function buildNavigationSections(canAccessScreen: (screenId: string) => boolean): NavigationSection[] {
  const sortedGroups = appScreenGroups.slice().sort((left, right) => left.sortOrder - right.sortOrder);
  const sections = new Map<AppScreenGroupId, NavigationSection>();

  sortedGroups.forEach((group) => {
    if (navigationGroupMerges[group.id]) return;
    sections.set(group.id, {
      id: group.id,
      title: group.name,
      icon: groupIcons[group.id],
      items: buildGroupItems(group.id, canAccessScreen),
    });
  });

  sortedGroups.forEach((group) => {
    const merge = navigationGroupMerges[group.id];
    const target = merge ? sections.get(merge.into) : undefined;
    if (!merge || !target) return;

    const items = buildGroupItems(group.id, canAccessScreen);
    if (items.length === 0) return;

    if (merge.mode === 'appended') {
      target.items.push(...items);
      return;
    }

    target.items.push({
      name: group.name,
      href: merge.href ?? items[0].href,
      screenId: `grupo-${group.id}`,
      icon: groupIcons[group.id],
      children: items.map(({ name, href, screenId }) => ({ name, href, screenId })),
    });
  });

  return Array.from(sections.values()).filter((section) => section.items.length > 0);
}

export function normalizeSearchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function filterNavigationSections(sections: NavigationSection[], search: string): NavigationSection[] {
  const query = normalizeSearchText(search);
  if (!query) return sections;

  return sections
    .map((section) => {
      const sectionMatches = normalizeSearchText(section.title).includes(query);
      if (sectionMatches) return section;

      const items = section.items
        .map((item) => {
          if (normalizeSearchText(item.name).includes(query)) return item;
          const children = item.children?.filter((child) => normalizeSearchText(child.name).includes(query));
          return children?.length ? { ...item, children } : null;
        })
        .filter((item): item is NavigationItem => item !== null);

      return { ...section, items };
    })
    .filter((section) => section.items.length > 0);
}

export function isPathActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  if (href === '/planejamento') return pathname.startsWith('/planejamento') || pathname.startsWith('/atividades');
  if (href === '/editor-documentos') return pathname === '/editor-documentos';
  if (href === '/requisicao-compra') return pathname.startsWith('/requisicao-compra') || pathname === '/refeitorio';
  if (href === '/refeitorio') return pathname.startsWith('/refeitorio') || pathname.startsWith('/requisicao-compra');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isChildPathActive(pathname: string, href: string) {
  if (href === '/requisicao-compra') return pathname.startsWith('/requisicao-compra');
  return pathname === href;
}

export function isItemActive(pathname: string, item: NavigationItem) {
  return isPathActive(pathname, item.href) || Boolean(item.children?.some((child) => isChildPathActive(pathname, child.href)));
}

export function findActiveSectionId(sections: NavigationSection[], pathname: string) {
  return sections.find((section) => section.items.some((item) => isItemActive(pathname, item)))?.id ?? null;
}

export function findActiveItemIds(sections: NavigationSection[], pathname: string) {
  const ids: Record<string, boolean> = {};
  sections.forEach((section) => {
    section.items.forEach((item) => {
      if (item.children?.length && isItemActive(pathname, item)) ids[item.screenId] = true;
    });
  });
  return ids;
}

// ---------------------------------------------------------------------------
// Mais usados: contagem local de acessos por tela (só neste navegador).
// ---------------------------------------------------------------------------

export const NAV_USAGE_STORAGE_KEY = 'siages-nav-usage';

type UsageMap = Record<string, number>;

export function readNavigationUsage(): UsageMap {
  try {
    const raw = localStorage.getItem(NAV_USAGE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

export function recordNavigationVisit(pathname: string): UsageMap {
  const screen = getScreenForPath(pathname);
  const usage = readNavigationUsage();
  if (!screen) return usage;

  const next = { ...usage, [screen.id]: (usage[screen.id] ?? 0) + 1 };
  try {
    localStorage.setItem(NAV_USAGE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // armazenamento indisponível: segue sem lembrar
  }
  return next;
}

export function getMostUsedScreens(
  usage: UsageMap,
  canAccessScreen: (screenId: string) => boolean,
  limit = 4,
): NavigationLeaf[] {
  return Object.entries(usage)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([screenId]) => appScreens.find((screen) => screen.id === screenId))
    .filter((screen): screen is NonNullable<typeof screen> => Boolean(screen && !screen.hiddenFromNavigation && !hiddenFromSidebar.has(screen.id) && canAccessScreen(screen.id)))
    .slice(0, limit)
    .map((screen) => {
      // Telas homônimas (ex.: "Dashboard" do Refeitório) aparecem pelo nome do grupo;
      // a do grupo que vem primeiro no menu mantém o próprio nome.
      const groupOrder = (groupId: string) => appScreenGroups.find((group) => group.id === groupId)?.sortOrder ?? 0;
      const firstHomonym = appScreens
        .filter((other) => other.name === screen.name && !other.hiddenFromNavigation)
        .sort((left, right) => groupOrder(left.groupId) - groupOrder(right.groupId))[0];
      const groupName = appScreenGroups.find((group) => group.id === screen.groupId)?.name;
      const name = firstHomonym && firstHomonym.id !== screen.id && groupName ? groupName : screen.name;
      return { name, href: screen.path, screenId: screen.id, icon: screen.icon };
    });
}
