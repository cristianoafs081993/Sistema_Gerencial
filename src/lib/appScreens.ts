import type { ComponentType } from 'react';
import {
  Activity,
  ArrowDownRight,
  Banknote,
  Bot,
  Boxes,
  Building2,
  ClipboardList,
  Coins,
  Clock3,
  FileCheck2,
  FileSearch,
  FileStack,
  FileText,
  FolderKanban,
  FolderSync,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  Layers,
  Lightbulb,
  ClipboardCheck,
  MessageSquare,
  Receipt,
  Scale,
  SearchCheck,
  ScanSearch,
  ScrollText,
  ShieldAlert,
  UserCog,
  Users,
  UtensilsCrossed,
  Wand2,
  Warehouse,
  Zap,
} from 'lucide-react';

export type AppScreenGroupId =
  | 'orcamentario'
  | 'financeiro'
  | 'contratos'
  | 'licitacoes'
  | 'projetos'
  | 'energia'
  | 'operacoes'
  | 'refeitorio'
  | 'documentos'
  | 'automacoes'
  | 'administracao';

export type AppScreenGroup = {
  id: AppScreenGroupId;
  name: string;
  sortOrder: number;
};

export type AppScreen = {
  id: string;
  groupId: AppScreenGroupId;
  name: string;
  path: string;
  icon: ComponentType<{ className?: string }>;
  sortOrder: number;
  isAdminOnly?: boolean;
  hiddenFromNavigation?: boolean;
};

export const ADMIN_USERS_SCREEN_ID = 'controle-usuarios';

export const appScreenGroups: AppScreenGroup[] = [
  { id: 'orcamentario', name: 'Orçamentário', sortOrder: 10 },
  { id: 'financeiro', name: 'Financeiro', sortOrder: 20 },
  { id: 'contratos', name: 'Contratos', sortOrder: 30 },
  { id: 'licitacoes', name: 'Licitações', sortOrder: 35 },
  { id: 'projetos', name: 'Projetos', sortOrder: 34 },
  { id: 'refeitorio', name: 'Refeitório', sortOrder: 36 },
  { id: 'energia', name: 'Energia', sortOrder: 37 },
  { id: 'operacoes', name: 'Operações', sortOrder: 38 },
  { id: 'documentos', name: 'Documentos', sortOrder: 40 },
  { id: 'automacoes', name: 'Automações', sortOrder: 50 },
  { id: 'administracao', name: 'Administração', sortOrder: 90 },
];

export const appScreens: AppScreen[] = [
  {
    id: 'projetos',
    groupId: 'projetos',
    name: 'ProTAD',
    path: '/projetos',
    icon: FolderKanban,
    sortOrder: 10,
  },  { id: 'bolsas', groupId: 'projetos', name: 'Bolsas', path: '/bolsas', icon: GraduationCap, sortOrder: 20 },
  { id: 'bolsas-lotes', groupId: 'projetos', name: 'Pagamento de bolsas', path: '/bolsas/lotes', icon: Banknote, sortOrder: 21 },
  { id: 'bolsas-orientador', groupId: 'projetos', name: 'Meus projetos de bolsa', path: '/bolsas/orientador', icon: ClipboardCheck, sortOrder: 22 },

  { id: 'dashboard', groupId: 'orcamentario', name: 'Dashboard', path: '/', icon: LayoutDashboard, sortOrder: 10 },
  { id: 'planejamento', groupId: 'orcamentario', name: 'Planejamento', path: '/planejamento', icon: FileText, sortOrder: 20 },
  { id: 'descentralizacoes', groupId: 'orcamentario', name: 'Descentralizações', path: '/descentralizacoes', icon: ArrowDownRight, sortOrder: 30 },
  { id: 'credito-disponivel', groupId: 'orcamentario', name: 'Crédito disponível', path: '/credito-disponivel', icon: Coins, sortOrder: 35 },
  { id: 'empenhos', groupId: 'orcamentario', name: 'Empenhos', path: '/empenhos', icon: Receipt, sortOrder: 40 },
  { id: 'liquidacoes-pagamentos', groupId: 'financeiro', name: 'Liquidações', path: '/liquidacoes-pagamentos', icon: Banknote, sortOrder: 10 },
  { id: 'financeiro', groupId: 'financeiro', name: 'Financeiro', path: '/financeiro', icon: ClipboardList, sortOrder: 20 },
  { id: 'lc', groupId: 'financeiro', name: 'Lista de Credores', path: '/lc', icon: ClipboardList, sortOrder: 30 },
  { id: 'retencoes-efd-reinf', groupId: 'financeiro', name: 'Retenções EFD-Reinf', path: '/retencoes-efd-reinf', icon: ShieldAlert, sortOrder: 40 },
  { id: 'rastreabilidade-pfs', groupId: 'financeiro', name: 'Rastreabilidade de PFs', path: '/rastreabilidade-pfs', icon: ClipboardList, sortOrder: 50 },
  { id: 'conciliacao-pfs', groupId: 'financeiro', name: 'Conciliação de PFs', path: '/conciliacao-pfs', icon: ScanSearch, sortOrder: 60 },
  { id: 'contratos', groupId: 'contratos', name: 'Contratos', path: '/contratos', icon: FileStack, sortOrder: 10 },
  { id: 'imr-documentacao', groupId: 'contratos', name: 'Documentação IMR', path: '/imr-documentacao', icon: FileCheck2, sortOrder: 15 },
  { id: 'cadastro-terceirizados', groupId: 'contratos', name: 'Cadastro de Terceirizados', path: '/cadastro-terceirizados', icon: UserCog, sortOrder: 25 },
  { id: 'pca', groupId: 'licitacoes', name: 'PCA', path: '/pca', icon: Layers, sortOrder: 2 },
  { id: 'pesquisa-precos', groupId: 'licitacoes', name: 'Pesquisa de Preços', path: '/pesquisa-precos', icon: SearchCheck, sortOrder: 5 },
  { id: 'pesquisa-precos-ead', groupId: 'licitacoes', name: 'Capacitação EAD', path: '/pesquisa-precos/ead', icon: GraduationCap, sortOrder: 6, hiddenFromNavigation: true },
  { id: 'licitacoes-pregoes', groupId: 'licitacoes', name: 'Pregões por UASG', path: '/licitacoes-pregoes', icon: ScrollText, sortOrder: 10 },
  { id: 'contratacoes-diretas', groupId: 'licitacoes', name: 'Contratações Diretas', path: '/contratacoes-diretas', icon: Scale, sortOrder: 12 },
  { id: 'irps', groupId: 'licitacoes', name: 'IRPs', path: '/irps', icon: ClipboardCheck, sortOrder: 15 },
  { id: 'atas-registro-precos', groupId: 'licitacoes', name: 'Atas e ARP', path: '/atas-registro-precos', icon: ClipboardList, sortOrder: 20 },
  { id: 'cadastro-fornecedores', groupId: 'licitacoes', name: 'Cadastro de Fornecedores', path: '/cadastro-fornecedores', icon: Users, sortOrder: 30, hiddenFromNavigation: true },
  { id: 'energia-visao-geral', groupId: 'energia', name: 'Visão Geral', path: '/energia', icon: Zap, sortOrder: 10 },
  { id: 'energia-cosern', groupId: 'energia', name: 'COSERN', path: '/energia/cosern', icon: Zap, sortOrder: 20 },
  { id: 'energia-mercatto', groupId: 'energia', name: 'Mercatto', path: '/energia/mercatto', icon: Zap, sortOrder: 30 },
  { id: 'energia-geracao-solar', groupId: 'energia', name: 'Geração Solar', path: '/energia/geracao-solar', icon: Zap, sortOrder: 40 },
  { id: 'energia-contratos', groupId: 'energia', name: 'Contratos de Energia', path: '/energia/contratos', icon: Zap, sortOrder: 50 },
  { id: 'energia-financeiro', groupId: 'energia', name: 'Financeiro de Energia', path: '/energia/financeiro', icon: Zap, sortOrder: 60 },
  { id: 'energia-esg', groupId: 'energia', name: 'Indicadores ESG', path: '/energia/esg', icon: Zap, sortOrder: 70 },
  { id: 'gerador-documentos', groupId: 'documentos', name: 'Gerador de Documentos', path: '/gerador-documentos', icon: Wand2, sortOrder: 10 },
  { id: 'editor-documentos', groupId: 'documentos', name: 'Editor de Documentos', path: '/editor-documentos', icon: Bot, sortOrder: 20 },
  { id: 'artefatos-licitacao', groupId: 'documentos', name: 'Artefatos de Licitação', path: '/artefatos-licitacao', icon: FileStack, sortOrder: 25 },
  { id: 'consultor', groupId: 'documentos', name: 'Consultor Jurídico', path: '/consultor', icon: MessageSquare, sortOrder: 30 },
  { id: 'suap', groupId: 'documentos', name: 'SUAP', path: '/suap', icon: FileStack, sortOrder: 40 },
  { id: 'mapeamentos', groupId: 'documentos', name: 'Mapeamento de Processos', path: '/mapeamentos', icon: GitBranch, sortOrder: 45 },
  { id: 'economia-tempo', groupId: 'automacoes', name: 'Economia de Tempo', path: '/economia-tempo', icon: Clock3, sortOrder: 10 },
  { id: 'almoxarifado', groupId: 'operacoes', name: 'Almoxarifado', path: '/almoxarifado', icon: Warehouse, sortOrder: 10 },
  { id: 'refeitorio', groupId: 'refeitorio', name: 'Refeitório', path: '/refeitorio', icon: UtensilsCrossed, sortOrder: 5, hiddenFromNavigation: true },
  { id: 'refeitorio-insumos', groupId: 'refeitorio', name: 'Dashboard', path: '/refeitorio/insumos', icon: LayoutDashboard, sortOrder: 10 },
  { id: 'requisicao-compra', groupId: 'refeitorio', name: 'Requisição de Compra', path: '/requisicao-compra', icon: ClipboardList, sortOrder: 20 },
  {
    id: 'controle-orgaos',
    groupId: 'administracao',
    name: 'Controle de Órgãos',
    path: '/controle-orgaos',
    icon: Building2,
    sortOrder: 5,
    isAdminOnly: true,
  },
  {
    id: ADMIN_USERS_SCREEN_ID,
    groupId: 'administracao',
    name: 'Controle de usuários',
    path: '/controle-usuarios',
    icon: UserCog,
    sortOrder: 10,
    isAdminOnly: true,
  },
  {
    id: 'audit-log',
    groupId: 'administracao',
    name: 'Trilha de Auditoria',
    path: '/audit-log',
    icon: FileSearch,
    sortOrder: 15,
    isAdminOnly: true,
  },
  {
    id: 'uso-sistema',
    groupId: 'administracao',
    name: 'Uso do Sistema',
    path: '/uso-sistema',
    icon: Activity,
    sortOrder: 16,
    isAdminOnly: true,
  },
  {
    id: 'sugestoes-recebidas',
    groupId: 'administracao',
    name: 'Sugestões recebidas',
    path: '/sugestoes/recebidas',
    icon: Lightbulb,
    sortOrder: 17,
    isAdminOnly: true,
  },
  {
    id: 'diagnostico-resultados',
    groupId: 'administracao',
    name: 'Diagnóstico da implantação',
    path: '/diagnostico/resultados',
    icon: ClipboardCheck,
    sortOrder: 18,
    isAdminOnly: true,
  },
  {
    id: 'design-system-preview',
    groupId: 'administracao',
    name: 'Design System',
    path: '/design-system-preview',
    icon: ShieldAlert,
    sortOrder: 20,
    isAdminOnly: true,
    hiddenFromNavigation: true,
  },
  {
    id: 'modelos-documentos',
    groupId: 'administracao',
    name: 'Modelos de documentos',
    path: '/modelos-documentos',
    icon: FileText,
    sortOrder: 30,
    isAdminOnly: true,
  },
  {
    id: 'importacao-dados',
    groupId: 'administracao',
    name: 'Importação de Dados',
    path: '/importacao-dados',
    icon: FolderSync,
    sortOrder: 35,
    isAdminOnly: true,
  },
  {
    id: 'paineis-reservados',
    groupId: 'administracao',
    name: 'Painéis reservados',
    path: '/paineis-reservados',
    icon: LayoutDashboard,
    sortOrder: 38,
    isAdminOnly: true,
  },
  {
    id: 'manutencao',
    groupId: 'administracao',
    name: 'Limpeza e Manutenção',
    path: '/manutencao',
    icon: ClipboardList,
    sortOrder: 40,
    isAdminOnly: true,
  },
];

const impliedScreenAccess: Record<string, string[]> = {
  // A coordenação de bolsas monta os lotes; a COFIN só recebe a tela de lotes.
  bolsas: ['bolsas-lotes'],
  'pesquisa-precos': ['cadastro-fornecedores', 'pesquisa-precos-ead'],
  'refeitorio': ['refeitorio-insumos', 'requisicao-compra'],
  'requisicao-compra': ['refeitorio', 'refeitorio-insumos'],
  'refeitorio-insumos': ['refeitorio', 'requisicao-compra'],
};

export function expandScreenAccessIds(screenIds: string[]) {
  const expanded = new Set(screenIds);

  for (const screenId of screenIds) {
    for (const impliedScreenId of impliedScreenAccess[screenId] || []) {
      expanded.add(impliedScreenId);
    }
  }

  return Array.from(expanded);
}

export function getScreenForPath(pathname: string) {
  // O painel de um campus aberto pela PROAD segue a mesma permissão do Dashboard.
  if (pathname.startsWith('/painel-campus/')) {
    return appScreens.find((screen) => screen.id === 'dashboard') || null;
  }

  if (pathname.startsWith('/planejamento') || pathname.startsWith('/atividades')) {
    return appScreens.find((screen) => screen.id === 'planejamento') || null;
  }

  if (pathname === '/pca-rascunho' || pathname.startsWith('/pca-rascunho/')) {
    return appScreens.find((screen) => screen.id === 'pca') || null;
  }

  return (
    appScreens
      .slice()
      .sort((left, right) => right.path.length - left.path.length)
      .find((screen) => {
        if (screen.path === '/') return pathname === '/';
        return pathname === screen.path || pathname.startsWith(`${screen.path}/`);
      }) || null
  );
}

export function isProductionScreen(screen: AppScreen) {
  return !screen.isAdminOnly && !screen.hiddenFromNavigation;
}
