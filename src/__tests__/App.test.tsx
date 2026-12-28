import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { Outlet } from 'react-router-dom';
import App from '@/App';

vi.mock('@/components/Layout', () => ({
  Layout: ({ children }: { children: ReactNode }) => <div data-testid="app-layout">{children}</div>,
}));

vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: () => <div data-testid="protected-route"><Outlet /></div>,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

vi.mock('@/components/ui/toaster', () => ({
  Toaster: () => null,
}));

vi.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({ isSuperAdmin: false, user: null }),
  useOptionalAuth: () => null,
  CampusViewProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/contexts/DataContext', () => ({
  DataProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/pages/Auth', () => ({
  default: () => <div>auth-page</div>,
}));

vi.mock('@/pages/Dashboard', () => ({
  default: () => <div>dashboard-page</div>,
}));

vi.mock('@/pages/Atividades', () => ({
  default: () => <div>atividades-page</div>,
}));

vi.mock('@/pages/Descentralizacoes', () => ({
  default: () => <div>descentralizacoes-page</div>,
}));

vi.mock('@/pages/Empenhos', () => ({
  default: () => <div>empenhos-page</div>,
}));

vi.mock('@/pages/CreditoDisponivel', () => ({
  default: () => <div>credito-disponivel-page</div>,
}));

vi.mock('@/pages/Contratos', () => ({
  default: () => <div>contratos-page</div>,
}));

vi.mock('@/pages/LiquidacoesPagamentos', () => ({
  default: () => <div>liquidacoes-page</div>,
}));

vi.mock('@/pages/Financeiro', () => ({
  default: () => <div>financeiro-page</div>,
}));

vi.mock('@/pages/LC', () => ({
  default: () => <div>lc-page</div>,
}));

vi.mock('@/pages/RetencoesFdReinfDesign', () => ({
  default: () => <div>retencoes-page</div>,
}));

vi.mock('@/pages/RastreabilidadePFs', () => ({
  default: () => <div>rastreabilidade-page</div>,
}));

vi.mock('@/pages/ConciliacaoPfs', () => ({
  default: () => <div>conciliacao-page</div>,
}));

vi.mock('@/pages/GeradorDocumentos', () => ({
  default: () => <div>gerador-page</div>,
}));

vi.mock('@/pages/EditorDocumentos', () => ({
  default: () => <div>editor-page</div>,
}));

vi.mock('@/pages/PriceResearchValidation', () => ({
  default: () => <div>price-research-validation-page</div>,
}));

vi.mock('@/pages/PriceResearchEad', () => ({
  default: () => <div>price-research-ead-page</div>,
}));

vi.mock('@/pages/energia/EnergiaCampus', () => ({
  default: () => <div>energia-page</div>,
}));

vi.mock('@/pages/ConsultorSessions', () => ({
  default: () => <div>consultor-page</div>,
}));

vi.mock('@/pages/Suap', () => ({
  default: () => <div>suap-page</div>,
}));

vi.mock('@/pages/SuapExtensionDispatch', () => ({
  default: () => <div>suap-extension-dispatch-page</div>,
}));

vi.mock('@/pages/SuapExtensionProcessInfo', () => ({
  default: () => <div>suap-extension-process-info-page</div>,
}));

vi.mock('@/pages/SuapExtensionDocumentAnalysis', () => ({
  default: () => <div>suap-extension-document-analysis-page</div>,
}));

vi.mock('@/pages/SuapExtensionPlanSummary', () => ({
  default: () => <div>suap-extension-plan-summary-page</div>,
}));

vi.mock('@/pages/EconomiaTempo', () => ({
  default: () => <div>economia-tempo-page</div>,
}));

vi.mock('@/pages/ControleUsuarios', () => ({
  default: () => <div>controle-usuarios-page</div>,
}));

vi.mock('@/pages/DesignSystemPreview', () => ({
  default: () => <div>design-system-page</div>,
}));

vi.mock('@/pages/NotFound', () => ({
  default: () => <div>not-found-page</div>,
}));

describe('App routes', () => {
  it('renderiza a rota inicial do dashboard', async () => {
    window.history.pushState({}, '', '/');

    render(<App />);

    expect(await screen.findByText('dashboard-page')).toBeInTheDocument();
  });

  it('renderiza a rota de empenhos', async () => {
    window.history.pushState({}, '', '/empenhos');

    render(<App />);

    expect(await screen.findByText('empenhos-page')).toBeInTheDocument();
  });

  it('renderiza a rota de credito disponivel', async () => {
    window.history.pushState({}, '', '/credito-disponivel');

    render(<App />);

    expect(await screen.findByText('credito-disponivel-page')).toBeInTheDocument();
  });

  it('renderiza a rota de planejamento', async () => {
    window.history.pushState({}, '', '/planejamento/campus');

    render(<App />);

    expect(await screen.findByText('atividades-page')).toBeInTheDocument();
  });

  it('redireciona a rota legada de atividades para planejamento', async () => {
    window.history.pushState({}, '', '/atividades');

    render(<App />);

    expect(await screen.findByText('atividades-page')).toBeInTheDocument();
  });

  it('renderiza a rota de autenticacao', async () => {
    window.history.pushState({}, '', '/auth');

    render(<App />);

    expect(await screen.findByText('auth-page')).toBeInTheDocument();
  });

  it('renderiza a rota de controle de usuarios', async () => {
    window.history.pushState({}, '', '/controle-usuarios');

    render(<App />);

    expect(await screen.findByText('controle-usuarios-page')).toBeInTheDocument();
  });

  it('renderiza a rota de economia de tempo', async () => {
    window.history.pushState({}, '', '/economia-tempo');

    render(<App />);

    expect(await screen.findByText('economia-tempo-page')).toBeInTheDocument();
  });

  it('renderiza a rota de EAD da pesquisa de precos', async () => {
    window.history.pushState({}, '', '/pesquisa-precos/ead');

    render(<App />);

    expect(await screen.findByText('price-research-ead-page')).toBeInTheDocument();
  });

  it('renderiza a rota de validacao da pesquisa de precos', async () => {
    window.history.pushState({}, '', '/pesquisa-precos/validar?id=abc&auth=123');

    render(<App />);

    expect(await screen.findByText('price-research-validation-page')).toBeInTheDocument();
  });

  it('renderiza a rota leve da extensao SUAP sem layout global e fora de ProtectedRoute', async () => {
    window.history.pushState({}, '', '/suap-extensao/despacho');

    render(<App />);

    expect(await screen.findByText('suap-extension-dispatch-page')).toBeInTheDocument();
    expect(screen.queryByTestId('app-layout')).not.toBeInTheDocument();
    expect(screen.queryByTestId('protected-route')).not.toBeInTheDocument();
  });

  it('renderiza a rota leve de informacoes do processo SUAP sem layout global', async () => {
    window.history.pushState({}, '', '/suap-extensao/processo-info');

    render(<App />);

    expect(await screen.findByText('suap-extension-process-info-page')).toBeInTheDocument();
    expect(screen.queryByTestId('app-layout')).not.toBeInTheDocument();
  });

  it('renderiza a rota leve de analise de documento SUAP sem layout global', async () => {
    window.history.pushState({}, '', '/suap-extensao/documento-analise');

    render(<App />);

    expect(await screen.findByText('suap-extension-document-analysis-page')).toBeInTheDocument();
    expect(screen.queryByTestId('app-layout')).not.toBeInTheDocument();
  });

  it('renderiza a rota leve do resumo do plano SUAP sem layout global', async () => {
    window.history.pushState({}, '', '/suap-extensao/plano-resumo');

    render(<App />);

    expect(await screen.findByText('suap-extension-plan-summary-page')).toBeInTheDocument();
    expect(screen.queryByTestId('app-layout')).not.toBeInTheDocument();
  });

  it('renderiza as rotas do painel de energia', async () => {
    window.history.pushState({}, '', '/energia/geracao-solar');

    render(<App />);

    expect(await screen.findByText('energia-page')).toBeInTheDocument();
  });

  it('renderiza a pagina not found para rota desconhecida', async () => {
    window.history.pushState({}, '', '/rota-inexistente');

    render(<App />);

    expect(await screen.findByText('not-found-page')).toBeInTheDocument();
  });
});
