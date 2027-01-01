import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from '@/components/Layout';
import { PageBreadcrumb } from '@/components/design-system/PageBreadcrumb';
import { PageHeader } from '@/components/design-system/PageHeader';
import { useAuth } from '@/contexts/AuthContext';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

const renderWithProviders = (ui: ReactNode) =>
  render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('@/components/suap/SuapSyncPanel', () => ({
  SuapSyncPanel: () => <div>Painel de integração SUAP</div>,
}));
vi.mock('@/components/ai/AIAssistantWidget', () => ({
  AIAssistantWidget: ({ open, hideLauncher }: { open?: boolean; hideLauncher?: boolean }) => (
    <div>assistente-gerencial-widget:{open ? 'aberto' : 'fechado'}:{hideLauncher ? 'sem-botao' : 'com-botao'}</div>
  ),
}));


vi.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

if (typeof window !== 'undefined') {
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver = window.ResizeObserver || ResizeObserverMock;
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
}

const mockedUseAuth = vi.mocked(useAuth);
const mockedToast = vi.mocked(toast);
const updatePasswordMock = vi.fn();

describe('Layout', () => {

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-web-theme');
    mockedToast.warning.mockReset();
    updatePasswordMock.mockReset();
    mockedUseAuth.mockReturnValue({
      session: {
        user: {
          id: 'user-1',
          email: 'admin@ifrn.edu.br',
          user_metadata: {
            uses_default_password: true,
          },
        },
      } as never,
      user: {
        id: 'user-1',
        email: 'admin@ifrn.edu.br',
        user_metadata: {
          uses_default_password: true,
        },
      } as never,
      isAuthenticated: true,
      isLoading: false,
      isAccessLoading: false,
      accessError: null,
      isSuperAdmin: true,
      canInviteUsers: true,
      canManageUsers: true,
      userGroups: [],
      screenAccessIds: [],
      userOrg: {
        id: 'org-1',
        slug: 'ifrn-cn',
        name: 'IFRN Campus Currais Novos',
        role: 'member',
      },
      canAccessScreen: vi.fn(() => true),
      canAccessPath: vi.fn(() => true),
      signInWithPassword: vi.fn(),
      updatePassword: updatePasswordMock,
      requestPasswordReset: vi.fn(),
      signOut: vi.fn(),
    });
  });

  it('exibe aviso quando o usuario usa senha padrao', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(mockedToast.warning).toHaveBeenCalledWith(
      'Sua conta foi criada com a senha padrão "ifrn". Recomenda-se trocar a senha no próximo acesso.',
    );
  });

  it('só baixa o assistente gerencial quando ele é aberto, para deixar a abertura leve', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/^assistente-gerencial-widget/)).not.toBeInTheDocument();
  });

  it('mostra o orgao do usuario autenticado no menu do perfil', () => {
    mockedUseAuth.mockReturnValue({
      ...mockedUseAuth(),
      userOrg: {
        id: 'org-2',
        slug: 'ifrn-reitoria',
        name: 'IFRN Reitoria',
        role: 'member',
      },
    });

    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir configurações do usuário' }), { key: 'ArrowDown' });

    expect(screen.getByText('IFRN Reitoria')).toBeInTheDocument();
    expect(screen.queryByText('IFRN Campus Currais Novos')).not.toBeInTheDocument();
  });

  it('abre o Assistente Gerencial pelo menu do usuário, sem botão flutuante', async () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir configurações do usuário' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: /Assistente Gerencial IA/ }));

    expect(await screen.findByText('assistente-gerencial-widget:aberto:sem-botao')).toBeInTheDocument();
  });

  it('mostra a versão abaixo do nome do sistema na sidebar', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.getByText('Versão 3.0')).toBeInTheDocument();
    const footer = screen.getByTestId('app-institutional-footer');
    expect(within(footer).getByRole('img', { name: 'Instituto Federal do Rio Grande do Norte' })).toBeInTheDocument();
  });

  it('abre a configuração da integração SUAP pelo menu do usuário', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir configurações do usuário' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: /configurar integração com o suap/i }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Configurar integração com o SUAP');
    expect(screen.getByText('Painel de integração SUAP')).toBeInTheDocument();
  });

  it('não oferece seletor de temas: o visual Paretto Institucional é único', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByTitle('Alternar Tema do SUAP Design System')).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir configurações do usuário' }), { key: 'ArrowDown' });

    expect(screen.getByText('Alterar senha')).toBeInTheDocument();
    expect(screen.queryByText('Padrão de design (SUAP)')).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute('data-suap-theme');
  });

  it('permite alterar a senha pelo menu do usuário', async () => {
    updatePasswordMock.mockResolvedValue(null);

    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Abrir configurações do usuário' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: /alterar senha/i }));
    fireEvent.change(screen.getByLabelText('Nova senha'), {
      target: { value: 'nova-senha-123' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), {
      target: { value: 'nova-senha-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /salvar nova senha/i }));

    await waitFor(() => {
      expect(updatePasswordMock).toHaveBeenCalledWith('nova-senha-123');
    });
  });

  it('mostra controle de usuarios quando a tela esta permitida', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Administração'));

    expect(screen.getByText('Controle de usuários')).toBeInTheDocument();
  });

  it('troca a barra de busca do header por uma lupa que abre a central de comandos', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText('Buscar módulo')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir busca e comandos' })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Planejamento'));

    expect(screen.getByText('Campus')).toBeInTheDocument();
    expect(screen.getAllByText('Dashboard')[0]).toBeInTheDocument();
  });

  it('esconde o atalho Ctrl K do header no celular e deixa só a lupa', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.getByText('Ctrl K')).toHaveClass('hidden', 'md:inline-flex');

    // `.kbd-shortcut` fica depois de `.hidden` no CSS gerado: se definir display, o atalho volta ao celular.
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const rule = css.match(/\.kbd-shortcut\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('@apply');
    expect(rule).not.toMatch(/\b(inline-flex|inline-block|flex|block|grid)\b|display:/);
  });

  it('exibe a biblioteca de artefatos no grupo de documentos', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Documentos'));

    expect(screen.getByText('Artefatos de Licitação')).toBeInTheDocument();
  });

  it('exibe modulos de licitacoes no grupo de licitacoes', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Licitações'));

    expect(screen.getByText('Pregões por UASG')).toBeInTheDocument();
    expect(screen.getByText('Atas e ARP')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Pesquisa de Preços'));
    expect(screen.getByText('Capacitação EAD')).toBeInTheDocument();
  });



  it('mantem capacitacao EAD como ultimo subitem e nao marca cotacoes quando EAD esta ativo', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/pesquisa-precos/ead']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const cotacoes = screen.getByRole('link', { name: 'Cotações' });
    const cadastro = screen.getByRole('link', { name: 'Cadastro de Fornecedores' });
    const capacitacao = screen.getByRole('link', { name: 'Capacitação EAD' });

    expect(cotacoes.compareDocumentPosition(cadastro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cadastro.compareDocumentPosition(capacitacao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cotacoes).not.toHaveClass('font-bold');
    expect(capacitacao).toHaveClass('font-bold');
  });

  it('exibe credito disponivel no grupo orcamentario', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Orçamentário' }));

    expect(screen.getByText('Crédito disponível')).toBeInTheDocument();
  });

  it('exibe o painel de energia na sidebar', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Energia'));

    expect(screen.getByText('Indicadores ESG')).toBeInTheDocument();
  });

  it('mantem a ordem dos tipos do editor na sidebar', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/editor-documentos/termo-referencia-compras']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(
      screen
        .getAllByRole('link')
        .map((link) => link.textContent)
        .filter((text) =>
          [
            'Despacho de Liquidação',
            'ETP — Serviços Contínuos',
            'Mapa de Risco',
            'Termo de Referência',
            'Contrato de Serviço IFRN',
          ].includes(text || ''),
        ),
    ).toEqual([
      'Despacho de Liquidação',
      'ETP — Serviços Contínuos',
      'Mapa de Risco',
      'Termo de Referência',
      'Contrato de Serviço IFRN',
    ]);
  });

  it('abre a Command Palette ao clicar no atalho do header', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /abrir busca e comandos/i }));

    expect(screen.getByPlaceholderText(/digite um comando/i)).toBeInTheDocument();
  });


  it('permite alternar a sidebar para o modo compacto (Rail Mode)', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const toggleButton = screen.getByRole('button', { name: /recolher barra lateral/i });
    fireEvent.click(toggleButton);

    expect(screen.getByRole('button', { name: /expandir barra lateral/i })).toBeInTheDocument();
  });

  it('exibe o botão da central de notificações no cabeçalho e abre o popover', () => {
    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const notifButton = screen.getByRole('button', { name: /abrir central de notificações/i });
    expect(notifButton).toBeInTheDocument();

    fireEvent.click(notifButton);
    expect(screen.getByText('Notificações')).toBeInTheDocument();
    expect(screen.getByText(/eventos/i)).toBeInTheDocument();
  });

  it('agrupa Refeitório e Energia dentro de Operações e tira o Almoxarifado do menu', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/refeitorio/insumos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Operações' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Refeitório' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Requisição de Compra' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Energia' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Refeitório' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Almoxarifado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Automações' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Economia de Tempo' })).toBeInTheDocument();
  });

  it('abre só a seção da tela atual e fecha a anterior ao abrir outra', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const orcamentario = screen.getByRole('button', { name: 'Orçamentário' });
    const financeiro = screen.getByRole('button', { name: 'Financeiro' });
    expect(orcamentario).toHaveAttribute('aria-expanded', 'true');
    expect(financeiro).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Contratos' })).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(financeiro);

    expect(financeiro).toHaveAttribute('aria-expanded', 'true');
    expect(orcamentario).toHaveAttribute('aria-expanded', 'false');
  });

  it('volta para a seção da tela atual ao reabrir o menu no celular', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Documentos' }));
    expect(screen.getByRole('button', { name: 'Orçamentário' })).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Abrir menu' }));

    expect(screen.getByRole('button', { name: 'Orçamentário' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Documentos' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('não mostra busca nem mais usados dentro do menu lateral', () => {
    localStorage.setItem('siages-nav-usage', JSON.stringify({ contratos: 5 }));

    renderWithProviders(
      <MemoryRouter>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText('Buscar no menu')).not.toBeInTheDocument();
    expect(screen.queryByText('Mais usados')).not.toBeInTheDocument();
  });

  it('mantém apenas h1 acessível (sem bloco visível de módulo/título) quando a página não declara PageHeader', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/contratos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1, name: 'Contratos' });
    expect(heading).toHaveClass('sr-only');
  });

  it('não exibe título visível nas telas do módulo Orçamentário (só h1 acessível)', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1, name: 'Empenhos' });
    expect(heading).toHaveClass('sr-only');
  });

  it('não duplica o cabeçalho quando a página declara PageHeader com ações e mantém h1 sr-only sem descrição visível', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <PageHeader
            title="Título próprio"
            eyebrow="Módulo"
            description="Descrição da página"
            actions={<button type="button">Ação teste</button>}
          />
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId('page-header')).toHaveLength(1);
    const heading = screen.getByRole('heading', { level: 1, name: 'Título próprio' });
    expect(heading).toHaveClass('sr-only');
    expect(screen.queryByRole('heading', { level: 1, name: 'Empenhos' })).not.toBeInTheDocument();
    expect(screen.queryByText('Descrição da página')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ação teste' })).toBeInTheDocument();
  });

  it('exibe os grupos da sidebar capitalizados em 14px sem caixa alta e os itens em 13px', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const groupButton = screen.getByRole('button', { name: 'Orçamentário' });
    expect(groupButton).toHaveClass('text-sm', 'font-semibold');
    expect(groupButton).not.toHaveClass('uppercase');

    const empenhosLink = screen.getByRole('link', { name: 'Empenhos' });
    expect(empenhosLink).toHaveClass('text-[13px]');
  });

  it('mantém tema único oficial sem seletor temporário de visualização no cabeçalho', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('web-ui-theme-switcher')).not.toBeInTheDocument();
  });

  it('exibe trilha de contexto da tela atual no cabeçalho sem seletor de campus solto', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={['/empenhos']}>
        <Layout>
          <div>conteudo</div>
        </Layout>
      </MemoryRouter>,
    );

    const trail = screen.getByTestId('header-context-trail');
    expect(within(trail).getByText('Orçamentário')).toBeInTheDocument();
    expect(within(trail).getByText('Empenhos')).toBeInTheDocument();
    expect(screen.queryByTestId('header-campus-switcher')).not.toBeInTheDocument();
  });

  it('promove PageBreadcrumb para o cabeçalho sem duplicar trilha no corpo e inclui subitens de rota', () => {
    const { unmount } = renderWithProviders(
      <MemoryRouter initialEntries={['/bolsas/projeto/p1']}>
        <Layout>
          <PageBreadcrumb items={[{ label: 'Bolsas', to: '/bolsas' }, { label: 'Projeto Teste' }]} />
          <div>conteudo detalhe</div>
        </Layout>
      </MemoryRouter>,
    );

    const trail = screen.getByTestId('header-context-trail');
    expect(within(trail).getByText('Projetos')).toBeInTheDocument();
    expect(within(trail).getByRole('link', { name: 'Bolsas' })).toHaveAttribute('href', '/bolsas');
    expect(within(trail).getByText('Projeto Teste')).toBeInTheDocument();
    // Não duplica trilha inline dentro de <main>
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument();

    unmount();

    renderWithProviders(
      <MemoryRouter initialEntries={['/planejamento/campus']}>
        <Layout>
          <div>conteudo planejamento</div>
        </Layout>
      </MemoryRouter>,
    );

    const subTrail = screen.getByTestId('header-context-trail');
    expect(within(subTrail).getByText('Orçamentário')).toBeInTheDocument();
    expect(within(subTrail).getByText('Planejamento')).toBeInTheDocument();
    expect(within(subTrail).getByText('Campus')).toBeInTheDocument();
  });
});


