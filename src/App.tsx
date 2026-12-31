import { Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { CampusConsultaProvider } from '@/contexts/CampusConsultaContext';
import { RouteLoadingFallback } from '@/components/design-system/RouteLoadingFallback';
import { Layout } from '@/components/Layout';
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UsageTelemetry } from '@/components/UsageTelemetry';
import { WebUiThemeSync } from '@/components/WebUiThemeSwitcher';
import { AuthProvider } from '@/contexts/AuthContext';
import { GeminiKeyHost } from '@/components/ai/GeminiKeyDialog';
import { DataProvider } from '@/contexts/DataContext';
import { lazyWithReload as lazy } from '@/lib/chunkReload';

import { MaintenanceProvider, useMaintenance } from '@/contexts/MaintenanceContext';

const AuthPage = lazy(() => import('./pages/Auth'));
const OAuthConsentimento = lazy(() => import('./pages/OAuthConsentimento'));
const Maintenance = lazy(() => import('./pages/Maintenance'));

const Dashboard = lazy(() => import('./pages/Dashboard'));
const PainelCampus = lazy(() => import('./pages/PainelCampus'));
const Atividades = lazy(() => import('./pages/Atividades'));
const Descentralizacoes = lazy(() => import('./pages/Descentralizacoes'));
const CreditoDisponivel = lazy(() => import('./pages/CreditoDisponivel'));
const Empenhos = lazy(() => import('./pages/Empenhos'));
const Contratos = lazy(() => import('./pages/Contratos'));
const ImrDocumentacao = lazy(() => import('./pages/ImrDocumentacao'));
const ImrCompetenciaDetalhe = lazy(() => import('./pages/ImrCompetenciaDetalhe'));
const ImrContratoDetalhe = lazy(() => import('./pages/ImrContratoDetalhe'));
const Bolsas = lazy(() => import('./pages/Bolsas'));
const BolsaProjetoDetalhe = lazy(() => import('./pages/BolsaProjetoDetalhe'));
const BolsaCompetencia = lazy(() => import('./pages/BolsaCompetencia'));
const BolsasAvaliacao = lazy(() => import('./pages/BolsasAvaliacao'));
const BolsasLotes = lazy(() => import('./pages/BolsasLotes'));
const BolsaLoteDetalhe = lazy(() => import('./pages/BolsaLoteDetalhe'));
const BolsasOrientador = lazy(() => import('./pages/BolsasOrientador'));
const PortalFornecedorImr = lazy(() => import('./pages/PortalFornecedorImr'));
const PortalFornecedorSuap = lazy(() => import('./pages/PortalFornecedorSuap'));
const RequisicaoCompra = lazy(() => import('./pages/RequisicaoCompra'));
const CadastroTerceirizados = lazy(() => import('./pages/CadastroTerceirizados'));
const CadastroFornecedores = lazy(() => import('./pages/CadastroFornecedores'));
const LiquidacoesPagamentos = lazy(() => import('./pages/LiquidacoesPagamentos'));
const Financeiro = lazy(() => import('./pages/Financeiro'));
const LCPage = lazy(() => import('./pages/LC'));
const RetencoesEfdReinfPage = lazy(() => import('./pages/RetencoesFdReinfDesign'));
const RastreabilidadePFs = lazy(() => import('./pages/RastreabilidadePFs'));
const ConciliacaoPfs = lazy(() => import('./pages/ConciliacaoPfs'));
const GeradorDocumentos = lazy(() => import('./pages/GeradorDocumentos'));
const EditorDocumentos = lazy(() => import('./pages/EditorDocumentos'));
const ArtefatosLicitacao = lazy(() => import('./pages/ArtefatosLicitacao'));
const PesquisaPrecos = lazy(() => import('./pages/PesquisaPrecos'));
const PriceResearchEad = lazy(() => import('./pages/PriceResearchEad'));
const PriceResearchValidation = lazy(() => import('./pages/PriceResearchValidation'));
const LicitacoesPregoes = lazy(() => import('./pages/LicitacoesPregoes'));
const ContratacoesDiretas = lazy(() => import('./pages/ContratacoesDiretas'));
const Irps = lazy(() => import('./pages/Irps'));
const Pca = lazy(() => import('./pages/Pca'));
const AtasRegistroPrecos = lazy(() => import('./pages/AtasRegistroPrecos'));
const EnergiaCampus = lazy(() => import('./pages/energia/EnergiaCampus'));
const Consultor = lazy(() => import('./pages/ConsultorSessions'));
const Suap = lazy(() => import('./pages/Suap'));
const SuapCallback = lazy(() => import('./pages/SuapCallback'));
const SuapExtensionDispatch = lazy(() => import('./pages/SuapExtensionDispatch'));
const SuapExtensionProcessInfo = lazy(() => import('./pages/SuapExtensionProcessInfo'));
const SuapProcessMapping = lazy(() => import('./pages/SuapProcessMapping'));
const SuapExtensionDocumentAnalysis = lazy(() => import('./pages/SuapExtensionDocumentAnalysis'));
const SuapExtensionLc = lazy(() => import('./pages/SuapExtensionLc'));
const SuapExtensionPlanSummary = lazy(() => import('./pages/SuapExtensionPlanSummary'));
const ComprasnetEtpExtension = lazy(() => import('./pages/ComprasnetEtpExtension'));
const EconomiaTempo = lazy(() => import('./pages/EconomiaTempo'));
const ControleUsuarios = lazy(() => import('./pages/ControleUsuarios'));
const ModelosDocumentos = lazy(() => import('./pages/ModelosDocumentos'));
const DesignSystemPreview = lazy(() => import('./pages/DesignSystemPreview'));
const DashboardCloudscapePreview = lazy(() => import('./pages/DashboardCloudscapePreview'));
const ManutencaoAdmin = lazy(() => import('./pages/ManutencaoAdmin'));
const ImportacaoDados = lazy(() => import('./pages/ImportacaoDados'));
const Almoxarifado = lazy(() => import('./pages/Almoxarifado'));
const RefeitorioInsumos = lazy(() => import('./pages/RefeitorioInsumos'));
const ControleOrgaos = lazy(() => import('./pages/ControleOrgaos'));
const AuditLog = lazy(() => import('./pages/AuditLog'));
const UsoSistema = lazy(() => import('./pages/UsoSistema'));
const Projetos = lazy(() => import('./pages/Projetos'));
const ProjetoDetalhe = lazy(() => import('./pages/ProjetoDetalhe'));
const Sugestoes = lazy(() => import('./pages/Sugestoes'));
const SugestoesRecebidas = lazy(() => import('./pages/SugestoesRecebidas'));
const DiagnosticoImplantacao = lazy(() => import('./pages/DiagnosticoImplantacao'));
const DiagnosticoResultados = lazy(() => import('./pages/DiagnosticoResultados'));
const PublicFeedback = lazy(() => import('./pages/PublicFeedback'));
const NotFound = lazy(() => import('./pages/NotFound'));

const queryClient = new QueryClient();

const AppShell = () => {
  const location = useLocation();
  return (
    <CampusConsultaProvider>
      <DataProvider>
        <Layout>
          <RouteErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<RouteLoadingFallback mode="content" />}>
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </Layout>
      </DataProvider>
    </CampusConsultaProvider>
  );
};

const SuapExtensionFrameShell = () => (
  <Suspense fallback={<RouteLoadingFallback mode="screen" />}>
    <Outlet />
  </Suspense>
);


const MaintenanceGate = ({ children }: { children: React.ReactNode }) => {
  const { isMaintenanceBlocking } = useMaintenance();
  const location = useLocation();

  if (
    location.pathname === '/manutencao-sistema' ||
    location.pathname === '/sistema-em-manutencao'
  ) {
    return (
      <Suspense fallback={<RouteLoadingFallback mode="screen" />}>
        <Maintenance />
      </Suspense>
    );
  }

  // Always allow /auth so administrators can authenticate from any browser/device
  if (location.pathname === '/auth') {
    return <>{children}</>;
  }

  if (isMaintenanceBlocking) {
    return (
      <Suspense fallback={<RouteLoadingFallback mode="screen" />}>
        <Maintenance />
      </Suspense>
    );
  }

  return <>{children}</>;
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <MaintenanceProvider>
            <Toaster />
            <Sonner />
            <GeminiKeyHost />
            <BrowserRouter
              future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true,
              }}
            >
              <UsageTelemetry />
              <WebUiThemeSync />
              <MaintenanceGate>
                <RouteErrorBoundary mode="screen">
                <Suspense fallback={<RouteLoadingFallback mode="screen" />}>
              <Routes>
                <Route path="/manutencao-sistema" element={<Maintenance />} />
                <Route path="/sistema-em-manutencao" element={<Maintenance />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/oauth/consentimento" element={<OAuthConsentimento />} />
              <Route path="/feedback-ambiente/:codigo" element={<PublicFeedback />} />
              <Route path="/portal-fornecedor" element={<PortalFornecedorSuap />} />
              <Route path="/portal-fornecedor/imr/competencia/:competenciaId" element={<PortalFornecedorImr />} />
              <Route path="/portal-fornecedor/imr/:token" element={<PortalFornecedorImr />} />
              <Route path="/suap-callback" element={<SuapCallback />} />
              <Route element={<SuapExtensionFrameShell />}>
                <Route path="/suap-extensao/despacho" element={<SuapExtensionDispatch />} />
                <Route path="/suap-extensao/processo-info" element={<SuapExtensionProcessInfo />} />
                <Route path="/suap-extensao/documento-analise" element={<SuapExtensionDocumentAnalysis />} />
                <Route path="/suap-extensao/lc" element={<SuapExtensionLc />} />
                <Route path="/comprasnet-extensao/etp" element={<ComprasnetEtpExtension />} />
              </Route>
              <Route element={<AppShell />}>
                <Route path="/suap" element={<Suap />} />
                <Route path="/pesquisa-precos/validar" element={<PriceResearchValidation />} />
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route path="/suap-extensao/plano-resumo" element={<SuapExtensionPlanSummary />} />
                <Route element={<AppShell />}>
                  <Route path="/mapeamentos" element={<SuapProcessMapping />} />
                  <Route path="/mapeamentos/:mappingId" element={<SuapProcessMapping />} />
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/painel-campus/:uasg" element={<PainelCampus />} />
                  {/* Visões de RAP e Contratos do painel: reservadas ao superadministrador (Administração) */}
                  <Route path="/paineis-reservados" element={<Navigate replace to="/paineis-reservados/rap" />} />
                  <Route path="/paineis-reservados/rap" element={<Dashboard view="rap" />} />
                  <Route path="/paineis-reservados/contratos" element={<Dashboard view="contratos" />} />
                  <Route path="/atividades/*" element={<Navigate replace to="/planejamento/campus" />} />
                  <Route path="/planejamento" element={<Navigate replace to="/planejamento/campus" />} />
                  <Route path="/planejamento/:scope" element={<Atividades />} />
                  <Route path="/descentralizacoes" element={<Descentralizacoes />} />
                  <Route path="/credito-disponivel" element={<CreditoDisponivel />} />
                  <Route path="/empenhos" element={<Empenhos />} />
                  <Route path="/contratos" element={<Contratos />} />
                  <Route path="/imr-documentacao" element={<ImrDocumentacao />} />
                  <Route path="/imr-documentacao/contrato/:imrContratoId" element={<ImrContratoDetalhe />} />
                  <Route path="/imr-documentacao/:competenciaId" element={<ImrCompetenciaDetalhe />} />
                  <Route path="/bolsas" element={<Bolsas />} />
                  <Route path="/bolsas/projeto/:projetoId" element={<BolsaProjetoDetalhe />} />
                  <Route path="/bolsas/avaliacao" element={<BolsasAvaliacao />} />
                  <Route path="/bolsas/competencia/:competenciaId" element={<BolsaCompetencia modo="coordenacao" />} />
                  <Route path="/bolsas/lotes" element={<BolsasLotes />} />
                  <Route path="/bolsas/lotes/:loteId" element={<BolsaLoteDetalhe />} />
                  <Route path="/bolsas/orientador" element={<BolsasOrientador />} />
                  <Route path="/bolsas/orientador/competencia/:competenciaId" element={<BolsaCompetencia modo="orientador" />} />
                  <Route path="/requisicao-compra" element={<RequisicaoCompra />} />
                  <Route path="/refeitorio" element={<Navigate replace to="/requisicao-compra" />} />
                  <Route path="/refeitorio/requisicoes" element={<Navigate replace to="/requisicao-compra" />} />
                  <Route path="/refeitorio/insumos" element={<RefeitorioInsumos />} />
                  <Route path="/cadastro-terceirizados" element={<CadastroTerceirizados />} />
                  <Route path="/liquidacoes-pagamentos" element={<LiquidacoesPagamentos />} />
                  <Route path="/liquidacoes-pagamento" element={<Navigate replace to="/liquidacoes-pagamentos" />} />
                  <Route path="/financeiro" element={<Financeiro />} />
                  <Route path="/lc" element={<LCPage />} />
                  <Route path="/retencoes-efd-reinf" element={<RetencoesEfdReinfPage />} />
                  <Route path="/rastreabilidade-pfs" element={<RastreabilidadePFs />} />
                  <Route path="/conciliacao-pfs" element={<ConciliacaoPfs />} />
                  <Route path="/gerador-documentos" element={<GeradorDocumentos />} />
                  <Route path="/editor-documentos" element={<EditorDocumentos />} />
                  <Route path="/editor-documentos/:modelId" element={<EditorDocumentos />} />
                  <Route path="/artefatos-licitacao" element={<ArtefatosLicitacao />} />
                  <Route path="/pesquisa-precos" element={<PesquisaPrecos />} />
                  <Route path="/pesquisa-precos/ead" element={<PriceResearchEad />} />
                  <Route path="/licitacoes-pregoes" element={<LicitacoesPregoes />} />
                  <Route path="/contratacoes-diretas" element={<ContratacoesDiretas />} />
                  <Route path="/irps" element={<Irps />} />
                  <Route path="/pca" element={<Pca />} />
                  <Route path="/pca-rascunho" element={<Navigate to="/pca" replace />} />
                  <Route path="/atas-registro-precos" element={<AtasRegistroPrecos />} />
                  <Route path="/cadastro-fornecedores" element={<CadastroFornecedores />} />
                  <Route path="/energia" element={<EnergiaCampus />} />
                  <Route path="/energia/cosern" element={<EnergiaCampus />} />
                  <Route path="/energia/mercatto" element={<EnergiaCampus />} />
                  <Route path="/energia/geracao-solar" element={<EnergiaCampus />} />
                  <Route path="/energia/contratos" element={<EnergiaCampus />} />
                  <Route path="/energia/financeiro" element={<EnergiaCampus />} />
                  <Route path="/energia/esg" element={<EnergiaCampus />} />
                  <Route path="/consultor" element={<Consultor />} />
                  <Route path="/economia-tempo" element={<EconomiaTempo />} />
                  <Route path="/controle-usuarios" element={<ControleUsuarios />} />
                  <Route path="/modelos-documentos" element={<ModelosDocumentos />} />
                  <Route path="/design-system-preview" element={<DesignSystemPreview />} />
                  <Route path="/dashboard-cloudscape-preview" element={<DashboardCloudscapePreview />} />
                  <Route path="/manutencao" element={<ManutencaoAdmin />} />
                  <Route path="/importacao-dados" element={<ImportacaoDados />} />
                  <Route path="/importacao" element={<Navigate replace to="/importacao-dados" />} />
                  <Route path="/almoxarifado" element={<Almoxarifado />} />
                  {/* Multi-órgão e auditoria — apenas superadmin */}
                  <Route path="/controle-orgaos" element={<ControleOrgaos />} />
                  <Route path="/audit-log" element={<AuditLog />} />
                  <Route path="/uso-sistema" element={<UsoSistema />} />
                  <Route path="/projetos" element={<Projetos />} />
                  <Route path="/projetos/:codigo" element={<ProjetoDetalhe />} />
                  <Route path="/sugestoes" element={<Sugestoes />} />
                  <Route path="/sugestoes/recebidas" element={<SugestoesRecebidas />} />
                  <Route path="/diagnostico" element={<DiagnosticoImplantacao />} />
                  <Route path="/diagnostico/resultados" element={<DiagnosticoResultados />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
                </RouteErrorBoundary>
        </MaintenanceGate>
      </BrowserRouter>
    </MaintenanceProvider>
  </AuthProvider>
</TooltipProvider>
</QueryClientProvider>
  );
};

export default App;
