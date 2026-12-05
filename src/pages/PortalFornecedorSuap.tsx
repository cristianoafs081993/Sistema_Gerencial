import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';

import { COMPETENCIA_STATUS_META, formatIsoDateBr } from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCompetenciaLabel } from '@/lib/imrDocumentacao';
import {
  clearSupplierSession,
  imrPortalFornecedorService,
  loadSavedSupplierSession,
  type SupplierSuapDashboardResponse,
} from '@/services/imrPortalFornecedorService';

/** Caminho interno para voltar ao SIAGES quando o portal foi aberto de dentro do app (mesma janela). */
function readVoltarPara(state: unknown): string | null {
  const value = (state as { voltarPara?: unknown } | null)?.voltarPara;
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

export default function PortalFornecedorSuapPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const voltarPara = readVoltarPara(location.state);
  const voltarButton = voltarPara ? (
    <Button type="button" variant="ghost" size="sm" className="-ml-2 w-fit" onClick={() => navigate(voltarPara)}>
      <ArrowLeft className="mr-1.5 h-4 w-4" />
      Voltar ao SIAGES
    </Button>
  ) : null;

  const [dashboard, setDashboard] = useState<SupplierSuapDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(loadSavedSupplierSession()));
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const saved = loadSavedSupplierSession();
    if (!saved) {
      setDashboard(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await imrPortalFornecedorService.listMyCompetencias();
      setDashboard(data);
    } catch (err) {
      clearSupplierSession();
      setDashboard(null);
      setError(err instanceof Error ? err.message : 'Sua sessão SUAP expirou. Entre novamente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSignInSuap = () => {
    imrPortalFornecedorService.startSuapLogin();
  };

  const handleSignOut = () => {
    clearSupplierSession();
    setDashboard(null);
    setError(null);
    toast.info('Sessão do Portal do Fornecedor encerrada.');
  };

  const pendingCount = useMemo(
    () =>
      (dashboard?.competencias || []).filter((c) =>
        ['aguardando_fornecedor', 'com_pendencias'].includes(c.status),
      ).length,
    [dashboard?.competencias],
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          Carregando contratos autorizados pelo SUAP...
        </div>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3 p-4 sm:p-6">
        {voltarButton ? <div className="w-full max-w-lg">{voltarButton}</div> : null}
        <Card className="w-full max-w-lg border-border bg-card shadow-card">
          <CardHeader className="space-y-3">
            <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              Portal do Fornecedor · IMR
            </div>
            <CardTitle className="text-2xl">Envio Mensal de Documentação</CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              Entre com sua conta <strong>SUAP</strong> para visualizar seus contratos ativos, acompanhar pendências e enviar os PDFs e planilhas mensais exigidos para o IMR.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="button" size="lg" className="w-full" onClick={handleSignInSuap}>
              <KeyRound className="mr-2 h-4 w-4" />
              Entrar com SUAP
            </Button>

            <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-1.5">
              <p className="font-semibold text-foreground">Como funciona a liberação de acesso?</p>
              <p>
                O acesso pelo SUAP é liberado automaticamente quando o <strong>CPF</strong> ou a <strong>matrícula SUAP</strong> do responsável (sócio/dono ou preposto) está cadastrado pelo fiscal no contrato do IMR.
              </p>
              <p>
                Caso não possua conta SUAP, utilize o <strong>link individual da competência</strong> enviado por e-mail pelo fiscal do contrato.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-8 px-4 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        {voltarButton}
        {/* Cabeçalho do fornecedor autenticado */}
        <Card className="border-border bg-card shadow-card">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
                Portal do Fornecedor · Documentação Mensal IMR
              </span>
              <CardTitle className="text-xl sm:text-2xl">Olá, {dashboard.supplier.nome}</CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                {[
                  dashboard.supplier.matricula ? `SUAP ${dashboard.supplier.matricula}` : '',
                  dashboard.supplier.cpfMasked ? `CPF ${dashboard.supplier.cpfMasked}` : '',
                  dashboard.supplier.email || '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void loadDashboard()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Atualizar
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={handleSignOut}>
                <LogOut className="mr-1.5 h-3.5 w-3.5" />
                Sair
              </Button>
            </div>
          </CardHeader>
        </Card>

        {/* Resumo rápido */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card className="border-border bg-card">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Contratos liberados</div>
                <div className="font-mono text-xl font-bold text-foreground">{dashboard.contratos.length}</div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border bg-card">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning/15 text-warning">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Competências pendentes</div>
                <div className="font-mono text-xl font-bold text-foreground">{pendingCount}</div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border bg-card">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success/15 text-success">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Total de entregas</div>
                <div className="font-mono text-xl font-bold text-foreground">{dashboard.competencias.length}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Lista de competências mensais */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-foreground">Entregas mensais (IMR)</h2>

          {dashboard.competencias.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma competência mensal foi aberta ainda para os seus contratos. Assim que o fiscal abrir o mês, ela aparecerá aqui automaticamente.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {dashboard.competencias.map((comp) => {
                const label = formatCompetenciaLabel(comp.ano, comp.mes);
                const statusMeta = COMPETENCIA_STATUS_META[comp.status];
                return (
                  <Card
                    key={comp.competenciaId}
                    className={`border transition-colors ${
                      comp.rejectedDocs > 0 ? 'border-destructive/40 bg-card' : 'border-border bg-card hover:border-primary/40'
                    }`}
                  >
                    <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            Contrato {comp.contratoNumero} — {label.long}
                          </span>
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                          {comp.rejectedDocs > 0 && (
                            <Badge variant="destructive">{comp.rejectedDocs} ajuste(s) pendente(s)</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {comp.fornecedorNome} · {comp.orgNome}
                          {comp.prazoEntrega ? ` · Prazo: ${formatIsoDateBr(comp.prazoEntrega)}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
                          <span className="font-mono">
                            Enviados: <strong className="text-foreground">{comp.uploadedDocs}/{comp.totalDocs}</strong>
                          </span>
                          <span className="font-mono">
                            Aprovados: <strong className="text-success">{comp.approvedDocs}/{comp.totalDocs}</strong>
                          </span>
                          {comp.submissionProtocol && (
                            <span className="inline-flex items-center gap-1 text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Protocolo {comp.submissionProtocol}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <Button
                          type="button"
                          onClick={() => navigate(`/portal-fornecedor/imr/competencia/${comp.competenciaId}`)}
                        >
                          {comp.rejectedDocs > 0 ? 'Corrigir envios' : comp.uploadedDocs < comp.totalDocs ? 'Enviar documentos' : 'Ver entrega'}
                          <ArrowRight className="ml-1.5 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
