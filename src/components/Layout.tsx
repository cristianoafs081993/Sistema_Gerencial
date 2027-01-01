import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useMyProfilePhoto } from '@/services/userProfile';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { handleNavigation, installNewVersionWatch } from '@/lib/newVersionWatch';
import {
  Bell,
  Bot,
  ChevronDown,
  ChevronRight,
  FolderSync,
  KeyRound,
  Lightbulb,
  ListChecks,
  ClipboardCheck,
  ImageOff,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { getPainelCampusUasg, useCampusConsulta } from '@/contexts/CampusConsultaContext';
import { openGeminiKeyDialog } from '@/lib/geminiKeyRequired';
import { useMaintenance } from '@/contexts/MaintenanceContext';
import { CampusConsultaTrail } from '@/components/CampusConsultaTrail';
import { useOptionalData } from '@/contexts/DataContext';
import {
  buildNavigationSections,
  findActiveItemIds,
  findActiveSectionId,
  isChildPathActive,
  isItemActive,
} from '@/lib/sidebarNavigation';
import { cn } from '@/lib/utils';
import { lazyWithReload } from '@/lib/chunkReload';
import { DEFAULT_IFRN_CAMPUS_UASG, IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SuapSyncPanel } from '@/components/suap/SuapSyncPanel';
import { CommandPalette } from '@/components/CommandPalette';
import { SugerirMelhoriaDialog } from '@/components/sugestoes/SugerirMelhoriaDialog';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { LogoIcon } from './Logo';
import { IfrnSignature } from './brand/IfrnSignature';
import { appScreenGroups } from '@/lib/appScreens';
import { AutoPageHeader, findScreenForPath, usePageHeaderRegistry } from '@/components/design-system/PageHeader';
import { useHeaderBreadcrumbRegistry, type PageBreadcrumbItem } from '@/components/design-system/PageBreadcrumb';
import { DataAvailabilityBoundary } from '@/components/DataAvailabilityBoundary';

// O assistente puxa as bibliotecas de planilha e PDF (~750 kB): só baixa quando for aberto.
const AIAssistantWidget = lazyWithReload(() =>
  import('@/components/ai/AIAssistantWidget').then((module) => ({ default: module.AIAssistantWidget })),
);

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();

  // Aba aberta antes de um deploy: passa para a versão nova na próxima troca de módulo.
  const previousPathRef = useRef(location.pathname);
  useEffect(() => installNewVersionWatch(), []);
  useEffect(() => {
    const previousPath = previousPathRef.current;
    previousPathRef.current = location.pathname;
    handleNavigation(previousPath, location.pathname);
  }, [location.pathname]);
  const {
    isAccessLoading,
    session,
    signOut,
    updatePassword,
    canAccessScreen,
    userOrg,
    userCampus,
    updateUserCampus,
    userGroups = [],
    isSuperAdmin,
  } = useAuth();
  const { settings: maintenanceSettings, toggleMaintenance } = useMaintenance();
  const dataContext = useOptionalData();
  const { hasPageHeader, registry: pageHeaderRegistry, Provider: PageHeaderProvider } = usePageHeaderRegistry();
  const {
    items: pageBreadcrumbItems,
    registry: headerBreadcrumbRegistry,
    Provider: HeaderBreadcrumbProvider,
  } = useHeaderBreadcrumbRegistry();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('siages-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  useEffect(() => {
    if (isAssistantOpen) setHasOpenedAssistant(true);
  }, [isAssistantOpen]);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);
  const [isSuapSettingsDialogOpen, setIsSuapSettingsDialogOpen] = useState(false);
  const [isSugestaoDialogOpen, setIsSugestaoDialogOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isUpdatingCampus, setIsUpdatingCampus] = useState(false);
  const isTerceirizado = userGroups.some((group) => group.slug === 'terceirizado');
  const activeCampus = userCampus ?? { codigo: DEFAULT_IFRN_CAMPUS_UASG, nome: 'Currais Novos' };
  // Na consulta de um campus pela PROAD, os dados são do campus consultado, mas o seletor mostra o campus salvo.
  const campusConsulta = useCampusConsulta();
  const navigate = useNavigate();
  const savedCampus = campusConsulta.campusProprio ?? activeCampus;

  const navigationSections = useMemo(() => buildNavigationSections(canAccessScreen), [canAccessScreen]);

  const headerTrailItems = useMemo<PageBreadcrumbItem[]>(() => {
    const screen = findScreenForPath(location.pathname);
    const group = screen ? appScreenGroups.find((item) => item.id === screen.groupId) : undefined;
    const groupName = group?.name ?? null;

    if (pageBreadcrumbItems && pageBreadcrumbItems.length > 0) {
      const firstLabel = pageBreadcrumbItems[0]?.label.trim().toLowerCase();
      const shouldPrependGroup = Boolean(groupName) && firstLabel !== groupName?.trim().toLowerCase();
      return shouldPrependGroup
        ? [{ label: groupName! }, ...pageBreadcrumbItems]
        : pageBreadcrumbItems;
    }

    // Verifica se a rota atual corresponde a um subitem da navegação (ex.: Planejamento › Campus)
    for (const section of navigationSections) {
      for (const item of section.items) {
        if (!item.children?.length) continue;
        const activeChild = item.children.find((child) => isChildPathActive(location.pathname, child.href));
        if (activeChild) {
          const items: PageBreadcrumbItem[] = [{ label: section.title }];
          if (item.name.trim().toLowerCase() !== section.title.trim().toLowerCase()) {
            items.push({ label: item.name, to: item.href });
          }
          items.push({ label: activeChild.name });
          return items;
        }
      }
    }

    if (!screen) return [];
    return [
      ...(groupName ? [{ label: groupName }] : []),
      { label: screen.name },
    ];
  }, [location.pathname, navigationSections, pageBreadcrumbItems]);

  const handleCampusChange = (codigo: string) => {
    if (codigo === savedCampus.codigo && !campusConsulta.campus) return;
    // Trocar o campus dos dados encerra a consulta de outro campus.
    if (campusConsulta.campus) {
      campusConsulta.encerrar();
      if (getPainelCampusUasg(location.pathname)) navigate('/');
    }
    setIsUpdatingCampus(true);
    void updateUserCampus?.(codigo)?.then(() => {
        toast.success('Campus atualizado. Os dados serão recarregados.');
        void dataContext?.refreshData();
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o campus.'))
      .finally(() => setIsUpdatingCampus(false));
  };

  const defaultPasswordToastRef = useRef<string | null>(null);
  // O menu abre só a seção (e o submenu) da tela atual. Abrir outra seção fecha a anterior.
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(() =>
    findActiveSectionId(navigationSections, location.pathname),
  );
  const [expandedSubmenus, setExpandedSubmenus] = useState<Record<string, boolean>>(() =>
    findActiveItemIds(navigationSections, location.pathname),
  );


  const isConsultor = location.pathname === '/consultor';
  const isMapeamentos = location.pathname.startsWith('/mapeamentos');
  const isFullScreenPage = isConsultor || isMapeamentos;
  const userEmail = session?.user?.email || null;
  const myPhoto = useMyProfilePhoto(session?.user?.id);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const visiblePhotoUrl = myPhoto.fotoVisivel && myPhoto.fotoUrl !== failedPhotoUrl ? myPhoto.fotoUrl : null;
  const orgLabel = isAccessLoading ? 'Carregando órgão...' : userOrg?.name || 'Órgão não vinculado';

  const toggleSidebarCollapsed = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('siages-sidebar-collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const userId = session?.user?.id || null;
    const usesDefaultPassword = session?.user?.user_metadata?.uses_default_password === true;

    if (!userId || !usesDefaultPassword || defaultPasswordToastRef.current === userId) return;

    defaultPasswordToastRef.current = userId;
    toast.warning('Sua conta foi criada com a senha padrão "ifrn". Recomenda-se trocar a senha no próximo acesso.');
  }, [session?.user?.id, session?.user?.user_metadata?.uses_default_password]);

  const resetNavigationToCurrentScreen = () => {
    setExpandedSectionId(findActiveSectionId(navigationSections, location.pathname));
    setExpandedSubmenus(findActiveItemIds(navigationSections, location.pathname));
  };

  useEffect(() => {
    resetNavigationToCurrentScreen();
    setSidebarOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  const openMobileSidebar = () => {
    resetNavigationToCurrentScreen();
    setSidebarOpen(true);
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);

    try {
      const error = await signOut();
      if (error) throw error;

      toast.success('Sessão encerrada.');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Falha ao encerrar a sessão.');
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      toast.error('Use uma senha com pelo menos 8 caracteres.');
      return;
    }

    if (newPassword !== newPasswordConfirmation) {
      toast.error('As senhas digitadas não coincidem.');
      return;
    }

    setIsUpdatingPassword(true);

    try {
      const error = await updatePassword(newPassword);
      if (error) throw error;

      setNewPassword('');
      setNewPasswordConfirmation('');
      setIsPasswordDialogOpen(false);
      toast.success('Senha alterada com sucesso.');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Falha ao alterar a senha.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const toggleSection = (sectionId: string) => {
    setExpandedSectionId((current) => (current === sectionId ? null : sectionId));
  };

  const toggleSubmenu = (screenId: string) => {
    setExpandedSubmenus((current) => ({ ...current, [screenId]: !current[screenId] }));
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        {sidebarOpen && (
          <button
            type="button"
            aria-label="Fechar menu"
            className="fixed inset-0 z-40 bg-foreground/40 backdrop-blur-xs lg:hidden transition-opacity duration-200 pointer-events-auto"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <aside
          data-layout-sidebar=""
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex h-screen shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar transition-all duration-250 ease-out lg:relative lg:translate-x-0',
            isSidebarCollapsed ? 'w-18' : 'w-72',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          {/* Brand Header */}
          <div
            data-layout-brand=""
            className={cn(
            'h-16 border-b border-sidebar-border flex items-center transition-all duration-200 relative bg-sidebar',
            // Filete institucional IF (verde + vermelho) no topo da marca
            "before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:content-[''] before:bg-[linear-gradient(90deg,hsl(var(--brand-sky))_0_88%,hsl(var(--brand-red))_88%)]",
            isSidebarCollapsed ? 'px-3 justify-center' : 'px-4 justify-between'
          )}>
            <Link
              to="/"
              className={cn('flex items-center no-underline gap-3 min-w-0', isSidebarCollapsed && 'justify-center')}
              onClick={() => setSidebarOpen(false)}
            >
              <LogoIcon size={isSidebarCollapsed ? 28 : 32} />
              {!isSidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <h1 className="font-extrabold text-lg tracking-[-0.04em] leading-none text-foreground flex items-center gap-1.5 m-0">
                    SIAGES <span className="text-[9px] tracking-[0.08em] uppercase bg-accent text-accent-foreground px-1.5 py-0.5 rounded-md font-bold">Beta</span>
                  </h1>
                  <p className="m-0 mt-0.5 truncate text-[11px] leading-tight font-medium text-muted-foreground">Versão 3.0</p>
                </div>
              )}
            </Link>

            {/* Mobile Close Button */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden shrink-0"
              onClick={() => setSidebarOpen(false)}
              aria-label="Fechar menu"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Navigation Section */}
          <nav
            aria-label="Menu principal"
            className={cn(
              'min-h-0 flex-1 overflow-y-auto scrollbar-thin bg-sidebar',
              isSidebarCollapsed ? 'px-2 py-3 space-y-3' : 'px-3 py-3 space-y-1',
            )}
          >

            {navigationSections.map((section) => {
              const sectionExpanded = expandedSectionId === section.id;
              const sectionActive = section.items.some((item) => isItemActive(location.pathname, item));
              const SectionIcon = section.icon;

              if (isSidebarCollapsed) {
                // Collapsed Rail Mode: Show concise icon triggers with tooltips
                return (
                  <div key={section.id} className="flex flex-col items-center space-y-1.5">
                    {section.items.map((item) => {
                      const active = isItemActive(location.pathname, item);
                      const ItemIcon = item.icon || SectionIcon;

                      return (
                        <Tooltip key={item.screenId}>
                          <TooltipTrigger asChild>
                            <Link
                              to={item.href}
                              data-layout-nav-item=""
                              data-active={active ? 'true' : 'false'}
                              onClick={() => setSidebarOpen(false)}
                              className={cn(
                                'flex h-10 w-10 items-center justify-center rounded-[9px] transition-all duration-150 relative group',
                                active
                                  ? 'bg-sidebar-accent text-sidebar-accent-foreground font-bold'
                                  : 'text-sidebar-foreground hover-hover:hover:bg-muted hover-hover:hover:text-foreground'
                              )}
                              aria-label={item.name}
                            >
                              <ItemIcon className="h-5 w-5 shrink-0" />
                            </Link>
                          </TooltipTrigger>
                          <TooltipContent side="right" sideOffset={12} className="flex flex-col gap-0.5">
                            <span className="font-semibold text-xs">{item.name}</span>
                            <span className="text-[10px] text-muted-foreground">{section.title}</span>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                );
              }

              // Expanded Mode: Full hierarchical navigation
              return (
                <div key={section.id}>
                  <button
                    type="button"
                    aria-expanded={sectionExpanded}
                    className={cn(
                      'flex w-full cursor-pointer select-none items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-sidebar-foreground transition-colors duration-150 hover-hover:hover:bg-muted hover-hover:hover:text-foreground',
                      (sectionExpanded || sectionActive) && 'text-foreground',
                    )}
                    onClick={() => toggleSection(section.id)}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SectionIcon className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-150', sectionActive && 'text-foreground')} />
                      <span className="truncate">{section.title}</span>
                    </span>
                    <ChevronRight
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 ease-out',
                        sectionExpanded ? 'rotate-90' : 'rotate-0',
                      )}
                    />
                  </button>

                  <div
                    className={cn(
                      'overflow-hidden pl-2 space-y-0.5 transition-[max-height,opacity,visibility] duration-200 ease-out',
                      sectionExpanded ? 'max-h-[900px] pb-2 opacity-100' : 'invisible max-h-0 opacity-0',
                    )}
                  >
                    {section.items.map((item) => {
                      const active = isItemActive(location.pathname, item);
                      const parentDirectlyActive = item.children?.length
                        ? location.pathname === item.href && !item.children.some(child => isChildPathActive(location.pathname, child.href))
                        : active;
                      const submenuExpanded = expandedSubmenus[item.screenId] ?? false;
                      const ItemIcon = item.icon;

                      if (item.children?.length) {
                        return (
                          <div key={item.screenId}>
                            <button
                              type="button"
                              data-layout-nav-item=""
                              data-active={parentDirectlyActive ? 'true' : 'false'}
                              aria-expanded={submenuExpanded}
                              className={cn(
                                'relative flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-3 py-2 text-left text-[13px] font-medium text-sidebar-foreground transition-colors duration-150 hover-hover:hover:bg-muted hover-hover:hover:text-foreground group',
                                parentDirectlyActive && 'bg-sidebar-accent text-sidebar-accent-foreground font-bold',
                              )}
                              onClick={() => toggleSubmenu(item.screenId)}
                            >
                              {ItemIcon && (
                                <ItemIcon
                                  className={cn(
                                    'h-4 w-4 shrink-0',
                                    parentDirectlyActive ? 'text-sidebar-accent-foreground' : active ? 'text-foreground' : 'text-sidebar-foreground',
                                  )}
                                />
                              )}
                              <span className="min-w-0 flex-1 truncate">{item.name}</span>
                              <ChevronRight
                                className={cn(
                                  'h-3 w-3 shrink-0 text-muted-foreground/60 transition-transform duration-150 ease-out',
                                  submenuExpanded && 'rotate-90',
                                )}
                              />
                            </button>

                            <div
                              className={cn(
                                'overflow-hidden border-l border-sidebar-border ml-[20px] pl-1.5 space-y-0.5 transition-[max-height,opacity,visibility] duration-200 ease-out',
                                submenuExpanded ? 'max-h-[500px] py-0.5 opacity-100' : 'invisible max-h-0 opacity-0',
                              )}
                            >
                              {item.children.map((child) => {
                                const childActive = isChildPathActive(location.pathname, child.href);

                                return (
                                  <Link
                                    key={child.screenId}
                                    to={child.href}
                                    data-layout-nav-item=""
                                    data-active={childActive ? 'true' : 'false'}
                                    onClick={() => setSidebarOpen(false)}
                                    className={cn(
                                      'relative flex items-center gap-2 rounded-md py-2 pl-3 pr-2 text-[13px] font-normal text-sidebar-foreground transition-colors duration-150 hover-hover:hover:bg-muted hover-hover:hover:text-foreground',
                                      childActive && 'bg-sidebar-accent font-bold text-sidebar-accent-foreground',
                                    )}
                                  >
                                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full bg-border transition-colors duration-150', childActive && 'bg-muted-foreground')} />
                                    <span className="truncate">{child.name}</span>
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <Link
                          key={item.screenId}
                          to={item.href}
                          data-layout-nav-item=""
                          data-active={active ? 'true' : 'false'}
                          onClick={() => setSidebarOpen(false)}
                          className={cn(
                            'relative flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-[13px] font-medium text-sidebar-foreground no-underline transition-colors duration-150 hover-hover:hover:bg-muted hover-hover:hover:text-foreground group',
                            active && 'bg-sidebar-accent text-sidebar-accent-foreground font-bold',
                          )}
                        >
                          {ItemIcon && (
                            <ItemIcon
                              className={cn(
                                'h-4 w-4 shrink-0',
                                active ? 'text-sidebar-accent-foreground' : 'text-sidebar-foreground',
                              )}
                            />
                          )}
                          <span className="truncate">{item.name}</span>
                          {active && <span data-layout-nav-dot="" className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          {/* Sidebar Footer & Collapse Toggle */}
          <div className={cn(
            // lg:min-h-[101px] — mesma altura do rodapé da página (app-institutional-footer), para as linhas baterem.
            'shrink-0 border-t border-sidebar-border bg-sidebar flex transition-all duration-200 lg:min-h-[101px]',
            isSidebarCollapsed ? 'p-2 flex-col items-center gap-2' : 'p-3 flex-col gap-2'
          )}>
            {session ? (
              isSidebarCollapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 rounded-[9px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => setIsSugestaoDialogOpen(true)}
                      aria-label="Sugerir melhoria"
                    >
                      <Lightbulb className="h-5 w-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Sugerir melhoria</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 w-full justify-start gap-2.5 rounded-[9px] px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    setSidebarOpen(false);
                    setIsSugestaoDialogOpen(true);
                  }}
                >
                  <Lightbulb className="h-4 w-4 shrink-0" />
                  Sugerir melhoria
                </Button>
              )
            ) : null}
            <div className="flex items-center justify-end w-full">

              {/* Desktop Rail Mode Toggle Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="hidden lg:flex h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={toggleSidebarCollapsed}
                    aria-label={isSidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
                  >
                    {isSidebarCollapsed ? (
                      <PanelLeftOpen className="h-4 w-4" />
                    ) : (
                      <PanelLeftClose className="h-4 w-4" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {isSidebarCollapsed ? 'Expandir barra lateral' : 'Recolher para modo compacto'}
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Header */}
          {/* Superadmin Maintenance Banner */}
          {isSuperAdmin && maintenanceSettings.enabled ? (
            <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-950 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold z-40">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-amber-700 animate-spin" />
                <span>
                  <strong>Modo de Manutenção ATIVO:</strong> Usuários comuns estão bloqueados nesta sessão.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs bg-white text-amber-900 border-amber-300 hover:bg-amber-100 shadow-2xs"
                  onClick={() => void toggleMaintenance(false)}
                >
                  Desativar Manutenção Agora
                </Button>
                <Link to="/controle-usuarios" className="underline text-amber-800 hover:text-amber-950">
                  Configurar
                </Link>
              </div>
            </div>
          ) : null}
          <header data-layout-header="" className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-sidebar-border bg-card px-4 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {/* Mobile menu trigger */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-lg lg:hidden text-foreground"
                onClick={openMobileSidebar}
                aria-label="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </Button>

              {/* Contexto completo da tela atual (módulo › tela › detalhe) */}
              {headerTrailItems.length > 0 ? (
                <nav
                  aria-label="Localização atual"
                  data-testid="header-context-trail"
                  className="flex min-w-0 items-center gap-1.5 text-sm"
                >
                  {headerTrailItems.map((item, index) => {
                    const isLast = index === headerTrailItems.length - 1;
                    const hideOnMobile = !isLast;
                    return (
                      <Fragment key={`${item.label}-${index}`}>
                        {index > 0 ? (
                          <ChevronRight
                            className={cn(
                              'h-3.5 w-3.5 shrink-0 text-muted-foreground/60',
                              'hidden sm:inline',
                            )}
                            aria-hidden="true"
                          />
                        ) : null}
                        {isLast ? (
                          <span aria-current="page" className="truncate font-bold text-foreground">
                            {item.label}
                          </span>
                        ) : item.to ? (
                          <Link
                            to={item.to}
                            className={cn(
                              'truncate text-xs font-semibold text-primary transition-colors hover:text-primary/80 hover:underline underline-offset-4',
                              hideOnMobile && 'hidden sm:inline',
                            )}
                          >
                            {item.label}
                          </Link>
                        ) : (
                          <span
                            className={cn(
                              'truncate text-xs font-semibold text-muted-foreground',
                              hideOnMobile && 'hidden sm:inline',
                            )}
                          >
                            {item.label}
                          </span>
                        )}
                      </Fragment>
                    );
                  })}
                </nav>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
              {/* Ações e metadados contextuais da tela atual (ex.: "Dados atualizados...", filtros) */}
              <div id="header-actions" className="flex items-center gap-1.5" />

              {/* Busca rápida / Command Palette (lupa no celular, campo compacto no desktop) */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setIsCommandPaletteOpen(true)}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-52 md:justify-between md:border-border md:bg-background/80 md:px-3.5 lg:w-64"
                    aria-label="Abrir busca e comandos"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Search className="h-4 w-4 shrink-0 text-primary" />
                      <span className="hidden truncate text-xs font-medium text-muted-foreground md:inline">
                        Pesquisar no SIAGES...
                      </span>
                    </span>
                    <kbd className="kbd-shortcut hidden md:inline-flex">Ctrl K</kbd>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Pesquisar no SIAGES (Ctrl K)</TooltipContent>
              </Tooltip>

              {/* Notification Center */}
              <NotificationCenter
                empenhos={dataContext?.empenhos}
                descentralizacoes={dataContext?.descentralizacoes}
                atividades={dataContext?.atividades}
                campusUasg={activeCampus.codigo}
                onSaveEmpenho={dataContext?.updateEmpenho}
              />

              {/* User settings */}
              {session && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-2 rounded-lg border-l border-border py-1 pl-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:gap-2.5 md:pl-3"
                      aria-label="Abrir configurações do usuário"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-xs font-bold text-primary-foreground select-none">
                        {visiblePhotoUrl ? (
                          <img
                            src={visiblePhotoUrl}
                            alt="Foto do usuário"
                            className="h-full w-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={() => setFailedPhotoUrl(visiblePhotoUrl)}
                          />
                        ) : (
                          userEmail ? userEmail.substring(0, 1).toUpperCase() : 'U'
                        )}
                      </div>
                      <div className="hidden flex-col text-right sm:flex">
                        <span className="text-xs font-semibold leading-none text-foreground">
                          {userEmail ? userEmail.split('@')[0] : 'Usuário'}
                        </span>
                        <span className="text-[10px] text-muted-foreground">{userEmail || ''}</span>
                      </div>
                      <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel className="space-y-2">
                      <div>
                        <p className="text-sm font-semibold leading-tight">{userEmail ? userEmail.split('@')[0] : 'Usuário'}</p>
                        <p className="truncate text-xs font-normal text-muted-foreground">{userEmail || ''}</p>
                      </div>
                      <div className="flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/50 px-2 py-1 text-[11px] font-medium text-foreground">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-primary animate-pulse" />
                        <span className="min-w-0 truncate" title={orgLabel}>{orgLabel}</span>
                      </div>
                      <div className="space-y-1 pt-1">
                        <label htmlFor="user-campus-select" className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Campus dos dados
                        </label>
                        <select
                          id="user-campus-select"
                          aria-label="Campus dos dados"
                          value={savedCampus.codigo}
                          disabled={isUpdatingCampus}
                          onChange={(event) => handleCampusChange(event.target.value)}
                          className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-primary"
                        >
                          {IFRN_CAMPUSES.map((campus) => (
                            <option key={campus.codigo} value={campus.codigo}>{campus.nome}</option>
                          ))}
                        </select>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setIsAssistantOpen(true)} className="gap-2">
                      <Bot className="h-4 w-4 text-primary" />
                      Assistente Gerencial IA
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setIsCommandPaletteOpen(true)} className="gap-2">
                      <Search className="h-4 w-4 text-primary" />
                      <span>Buscar comandos<span className="hidden md:inline"> (Ctrl+K)</span></span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setIsSuapSettingsDialogOpen(true)} className="gap-2">
                      <FolderSync className="h-4 w-4 text-primary" />
                      Configurar integração com o SUAP
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openGeminiKeyDialog()} className="gap-2">
                      <KeyRound className="h-4 w-4 text-primary" />
                      Chave do Gemini (IA)
                    </DropdownMenuItem>
                    {myPhoto.fotoUrl ? (
                      <DropdownMenuItem
                        disabled={myPhoto.isSaving}
                        onSelect={() => {
                          const nextVisible = !myPhoto.fotoVisivel;
                          void myPhoto.setVisible(nextVisible)
                            .then(() => toast.success(nextVisible ? 'Sua foto do SUAP voltou a aparecer.' : 'Sua foto foi ocultada para os outros usuários.'))
                            .catch((error) => toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar a foto.'));
                        }}
                        className="gap-2"
                      >
                        {myPhoto.fotoVisivel ? <ImageOff className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
                        {myPhoto.fotoVisivel ? 'Ocultar minha foto' : 'Mostrar minha foto'}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem asChild className="gap-2">
                      <Link to="/sugestoes">
                        <ListChecks className="h-4 w-4 text-primary" />
                        Minhas sugestões
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="gap-2">
                      <Link to="/diagnostico">
                        <ClipboardCheck className="h-4 w-4 text-primary" />
                        Questionário de diagnóstico
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setIsPasswordDialogOpen(true)} className="gap-2">
                      <KeyRound className="h-4 w-4" />
                      Alterar senha
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={isSigningOut}
                      onSelect={() => void handleSignOut()}
                      className="gap-2 text-destructive focus:text-destructive"
                    >
                      <LogOut className="h-4 w-4" />
                      Sair
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </header>

          <main
            className={cn(
              'min-h-0 flex-1 app-bg-soft animate-fade-in',
              isFullScreenPage ? 'p-0 overflow-hidden flex flex-col' : 'flex flex-col overflow-y-auto'
            )}
          >
            <div
              className={cn(
                'mx-auto w-full',
                isFullScreenPage ? 'max-w-none flex-1 flex flex-col min-h-0' : 'max-w-[1600px] flex-1 p-4 sm:p-6 lg:p-8'
              )}
            >
              <PageHeaderProvider value={pageHeaderRegistry}>
                <HeaderBreadcrumbProvider value={headerBreadcrumbRegistry}>
                  {!isFullScreenPage ? <CampusConsultaTrail /> : null}
                  {!isFullScreenPage && !hasPageHeader ? <AutoPageHeader /> : null}
                  <DataAvailabilityBoundary
                    error={dataContext?.dataError}
                    hasInitialDataError={dataContext?.hasInitialDataError}
                    isRefreshing={dataContext?.isRefreshing}
                    blocksContent={location.pathname === '/' || ['/planejamento/', '/empenhos', '/descentralizacoes', '/credito-disponivel', '/contratos'].some(path => location.pathname.startsWith(path))}
                    onRetry={() => dataContext?.refreshData()}
                  >
                    {children}
                  </DataAvailabilityBoundary>
                </HeaderBreadcrumbProvider>
              </PageHeaderProvider>
            </div>
            {!isFullScreenPage ? (
              <footer
                data-testid="app-institutional-footer"
                className="mt-6 flex shrink-0 items-center border-t border-sidebar-border bg-card px-4 py-4 sm:px-6 lg:h-[101px] lg:px-8 lg:py-0"
              >
                <div className="mx-auto flex w-full max-w-[1600px] items-center justify-center gap-3">
                  <IfrnSignature height={40} />
                  <span aria-hidden="true" className="h-5 w-px bg-border" />
                  <span className="text-[11px] font-medium text-muted-foreground">SIAGES · Versão 3.0</span>
                </div>
              </footer>
            ) : null}
          </main>
        </div>

        <SugerirMelhoriaDialog open={isSugestaoDialogOpen} onOpenChange={setIsSugestaoDialogOpen} />

        {/* Global Command Palette Dialog */}
        <CommandPalette
          open={isCommandPaletteOpen}
          onOpenChange={setIsCommandPaletteOpen}
          onOpenSuapSync={() => setIsSuapSettingsDialogOpen(true)}
          onOpenPasswordChange={() => setIsPasswordDialogOpen(true)}
          onSignOut={() => void handleSignOut()}
          empenhosList={dataContext?.empenhos}
          contratosList={isTerceirizado ? [] : dataContext?.contratos}
          contratosEmpenhosList={isTerceirizado ? [] : dataContext?.contratosEmpenhos}
          disableContractSearch={isTerceirizado}
          atividadesList={dataContext?.atividades}
          onSaveEmpenho={dataContext?.updateEmpenho}
          campusUasg={activeCampus.codigo}
        />


        {/* SUAP Sync Modal */}
        <Dialog open={isSuapSettingsDialogOpen} onOpenChange={setIsSuapSettingsDialogOpen}>
          <DialogContent className="flex h-[min(90vh,900px)] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
            <DialogHeader className="border-b border-border px-6 py-5">
              <DialogTitle className="flex items-center gap-2">
                <FolderSync className="h-5 w-5 text-primary" />
                Configurar integração com o SUAP
              </DialogTitle>
              <DialogDescription>
                Gerencie suas caixas de processos e execute sincronizações manuais ou automáticas.
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 overflow-y-auto p-6">
              {isSuapSettingsDialogOpen ? <SuapSyncPanel /> : null}
            </div>
          </DialogContent>
        </Dialog>

        {/* Password Change Modal */}
        <Dialog
          open={isPasswordDialogOpen}
          onOpenChange={(open) => {
            setIsPasswordDialogOpen(open);
            if (!open) {
              setNewPassword('');
              setNewPasswordConfirmation('');
            }
          }}
        >
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Alterar senha</DialogTitle>
              <DialogDescription>Defina uma nova senha de acesso com pelo menos 8 caracteres.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="layout-new-password" className="text-sm font-medium text-foreground">
                  Nova senha
                </label>
                <Input
                  id="layout-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="Mínimo de 8 caracteres"
                  autoComplete="new-password"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="layout-new-password-confirmation" className="text-sm font-medium text-foreground">
                  Confirmar senha
                </label>
                <Input
                  id="layout-new-password-confirmation"
                  type="password"
                  value={newPasswordConfirmation}
                  onChange={(event) => setNewPasswordConfirmation(event.target.value)}
                  placeholder="Repita a senha"
                  autoComplete="new-password"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      void handleChangePassword();
                    }
                  }}
                />
              </div>

              <Button
                type="button"
                className="w-full"
                disabled={isUpdatingPassword}
                onClick={() => void handleChangePassword()}
              >
                {isUpdatingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {isUpdatingPassword ? 'Salvando...' : 'Salvar nova senha'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        {hasOpenedAssistant ? (
          <Suspense fallback={null}>
            <AIAssistantWidget open={isAssistantOpen} onOpenChange={setIsAssistantOpen} hideLauncher />
          </Suspense>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
