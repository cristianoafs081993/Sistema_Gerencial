import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  COMPETENCIA_STATUS_META,
  REVIEW_STATUS_META,
  formatDateTimeBr,
  formatIsoDateBr,
} from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  formatBytes,
  formatCompetenciaLabel,
  isSpreadsheetFile,
  validateImrUploadFile,
  type ImrFormatoAceito,
} from '@/lib/imrDocumentacao';
import {
  imrPortalFornecedorService,
  type PortalFornecedorDoc,
  type PortalFornecedorResponse,
} from '@/services/imrPortalFornecedorService';

function acceptAttributeFor(formatos: ImrFormatoAceito): string {
  if (formatos === 'pdf') return '.pdf,application/pdf';
  if (formatos === 'planilha') {
    return '.xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/vnd.oasis.opendocument.spreadsheet';
  }
  return '.pdf,.xlsx,.xls,.csv,.ods,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/vnd.oasis.opendocument.spreadsheet';
}

export default function PortalFornecedorImrPage() {
  const { token = '', competenciaId = '' } = useParams<{ token?: string; competenciaId?: string }>();
  const navigate = useNavigate();
  const isSuapCompetenciaMode = Boolean(competenciaId && !token);

  const [portalData, setPortalData] = useState<PortalFornecedorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cnpjInput, setCnpjInput] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [markingDocId, setMarkingDocId] = useState<string | null>(null);
  const [pickingSentInOther, setPickingSentInOther] = useState<Record<string, boolean>>({});
  const [finalizing, setFinalizing] = useState(false);

  const loadPortal = useCallback(async () => {
    if (!token && !competenciaId) {
      setLoadError('Link inválido ou incompleto.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const response = await imrPortalFornecedorService.getPortal(
        isSuapCompetenciaMode ? { competenciaId } : token,
      );
      setPortalData(response);
      if (response.sender) {
        setSenderName(response.sender.name);
        setSenderEmail(response.sender.email);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o portal de entrega.');
    } finally {
      setLoading(false);
    }
  }, [token, competenciaId, isSuapCompetenciaMode]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const docs = useMemo(() => portalData?.documentos || [], [portalData?.documentos]);
  // Todos os itens são obrigatórios: o fornecedor é avisado do que falta ao tentar concluir.
  const missingDocs = useMemo(
    () => docs.filter((d) => !['enviado', 'aprovado', 'nao_se_aplica'].includes(d.review_status)),
    [docs],
  );
  const completedCount = docs.length - missingDocs.length;
  const docsById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const rejectedCount = useMemo(() => docs.filter((d) => d.review_status === 'rejeitado').length, [docs]);
  const canFinalize =
    docs.length > 0
    && !['anexado_suap', 'concluido'].includes(portalData?.portal.status || '');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    try {
      const res = await imrPortalFornecedorService.verifyAccess({
        token,
        cnpj: cnpjInput,
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
      });
      setPortalData(res);
      toast.success('Acesso confirmado. Você já pode anexar os documentos abaixo.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível confirmar os dados.');
    } finally {
      setVerifying(false);
    }
  };

  const handleFileSelected = async (doc: PortalFornecedorDoc, file: File | undefined) => {
    if (!file) return;
    const validation = validateImrUploadFile(file.name, file.type, file.size, doc.formatos_aceitos);
    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }

    setUploadingDocId(doc.id);
    try {
      const result = await imrPortalFornecedorService.uploadDocumento({
        ...(isSuapCompetenciaMode ? { competenciaId } : { token }),
        documentoId: doc.id,
        file,
        normalizedMimeType: validation.normalizedMimeType,
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
      });

      setPortalData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          portal: { ...prev.portal, status: result.status },
          documentos: prev.documentos.map((d) => (d.id === doc.id ? result.documento : d)),
        };
      });
      setPickingSentInOther((prev) => {
        if (!prev[doc.id]) return prev;
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
      toast.success(`"${doc.titulo}" enviado com sucesso.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao enviar arquivo.');
    } finally {
      setUploadingDocId(null);
    }
  };

  const handleDownloadOwnFile = async (doc: PortalFornecedorDoc) => {
    try {
      const signedUrl = await imrPortalFornecedorService.getDownloadUrl(
        isSuapCompetenciaMode ? { competenciaId } : token,
        doc.id,
      );
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o arquivo.');
    }
  };

  const handleMarkSentInOther = async (doc: PortalFornecedorDoc, enviadoEmDocumentoId: string | null) => {
    setMarkingDocId(doc.id);
    try {
      const result = await imrPortalFornecedorService.markSentInOther({
        ...(isSuapCompetenciaMode ? { competenciaId } : { token }),
        documentoId: doc.id,
        enviadoEmDocumentoId,
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
      });
      setPortalData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          portal: { ...prev.portal, status: result.status },
          documentos: prev.documentos.map((d) => (d.id === doc.id ? result.documento : d)),
        };
      });
      setPickingSentInOther((prev) => {
        if (!prev[doc.id]) return prev;
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
      if (enviadoEmDocumentoId) {
        const target = docsById.get(enviadoEmDocumentoId);
        toast.success(`"${doc.titulo}" marcado como enviado junto com "${target?.titulo || 'outro item'}".`);
      } else {
        toast.success(`"${doc.titulo}" voltou a aguardar arquivo.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o item.');
    } finally {
      setMarkingDocId(null);
    }
  };

  const handleFinalize = async () => {
    if (missingDocs.length > 0) {
      toast.error(
        missingDocs.length === 1
          ? `Falta enviar 1 item: ${missingDocs[0].titulo}.`
          : `Faltam ${missingDocs.length} itens: ${missingDocs.map((d) => d.titulo).join(', ')}.`,
        {
          description: 'Anexe o arquivo ou, se o documento já está em outro item, marque "Já enviei em outro item".',
        },
      );
      return;
    }
    if (!senderName.trim() || !senderEmail.trim()) {
      toast.error('Informe o nome e o e-mail do responsável pelo envio.');
      return;
    }
    setFinalizing(true);
    try {
      const res = await imrPortalFornecedorService.finalizeSubmission({
        ...(isSuapCompetenciaMode ? { competenciaId } : { token }),
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
      });
      setPortalData((prev) =>
        prev
          ? {
              ...prev,
              portal: {
                ...prev.portal,
                status: res.status,
                submittedAt: res.submittedAt,
                submittedByName: senderName.trim(),
                submissionProtocol: res.protocol,
              },
            }
          : prev,
      );
      toast.success(`Entrega concluída! Protocolo: ${res.protocol}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível concluir a entrega.');
    } finally {
      setFinalizing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          Carregando portal de documentação IMR...
        </div>
      </div>
    );
  }

  if (loadError || !portalData) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="w-full max-w-md border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              Link indisponível
            </CardTitle>
            <CardDescription>{loadError || 'Não foi possível localizar esta solicitação.'}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const { portal } = portalData;
  const compLabel = formatCompetenciaLabel(portal.ano, portal.mes);
  const compMeta = COMPETENCIA_STATUS_META[portal.status];

  return (
    <div className="min-h-screen bg-background py-8 px-4 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Cabeçalho institucional */}
        {(isSuapCompetenciaMode || portalData.authMode === 'suap') && (
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="px-2 text-muted-foreground hover:text-foreground"
              onClick={() => navigate('/portal-fornecedor')}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Voltar para meus contratos
            </Button>
          </div>
        )}
        <Card className="border-border bg-card shadow-card">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
                {portal.orgNome} · Documentação Mensal (IMR)
              </span>
              <Badge variant={compMeta.variant}>{compMeta.label}</Badge>
            </div>
            <div>
              <CardTitle className="text-xl sm:text-2xl">
                Contrato {portal.contratoNumero} — Competência {compLabel.long}
              </CardTitle>
              <CardDescription className="mt-1 text-sm text-foreground/80">
                {portal.fornecedorNome}
                {portal.fornecedorCnpjMasked ? ` · CNPJ ${portal.fornecedorCnpjMasked}` : ''}
                {portal.prazoEntrega ? ` · Prazo: ${formatIsoDateBr(portal.prazoEntrega)}` : ''}
              </CardDescription>
            </div>
            {portal.objeto && (
              <p className="text-xs text-muted-foreground leading-relaxed">{portal.objeto}</p>
            )}
          </CardHeader>
        </Card>

        {!portalData.verified ? (
          <Card className="border-border bg-card shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Confirmação da empresa contratada
              </CardTitle>
              <CardDescription>
                Confirme o CNPJ da empresa e identifique quem está realizando o envio dos documentos{portal.suapLoginAllowed ? ', ou entre diretamente com sua conta SUAP autorizada' : ''}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {portal.suapLoginAllowed && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-foreground">Acesso rápido via SUAP</p>
                    <p className="text-xs text-muted-foreground">
                      Se seu CPF ou matrícula SUAP está autorizado neste contrato, entre sem precisar digitar o CNPJ.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0 bg-card"
                    onClick={() => imrPortalFornecedorService.startSuapLogin(token || undefined)}
                  >
                    <KeyRound className="mr-1.5 h-4 w-4 text-primary" />
                    Entrar com SUAP
                  </Button>
                </div>
              )}
              <form onSubmit={handleVerify} className="space-y-4">
                {portalData.requiresCnpjVerification && (
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-cnpj">CNPJ da empresa contratada *</Label>
                    <Input
                      id="portal-cnpj"
                      required
                      value={cnpjInput}
                      onChange={(e) => setCnpjInput(e.target.value)}
                      placeholder="00.000.000/0001-00"
                      className="font-mono"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-sender-name">Seu nome completo *</Label>
                    <Input
                      id="portal-sender-name"
                      required
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Nome do preposto / responsável"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-sender-email">Seu e-mail *</Label>
                    <Input
                      id="portal-sender-email"
                      type="email"
                      required
                      value={senderEmail}
                      onChange={(e) => setSenderEmail(e.target.value)}
                      placeholder="contato@empresa.com.br"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" disabled={verifying}>
                    {verifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Acessar checklist de envio
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : (
          <>
            {portal.submissionProtocol && (
              <div className="rounded-xl border border-success/35 bg-success/10 px-4 py-3 text-sm text-success flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>
                    Entrega registrada sob o protocolo <strong className="font-mono">{portal.submissionProtocol}</strong> em{' '}
                    {formatDateTimeBr(portal.submittedAt)}.
                  </span>
                </div>
              </div>
            )}

            {rejectedCount > 0 && (
              <div role="alert" className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div>
                  <strong>{rejectedCount} item(ns) com ajuste solicitado pelo fiscal.</strong>{' '}
                  Reenvie os arquivos corrigidos nas linhas destacadas abaixo e clique novamente em Concluir envio.
                </div>
              </div>
            )}

            {!portalData.requiresCnpjVerification && (
              <Card className="border-border bg-card">
                <CardContent className="grid grid-cols-1 gap-4 pt-5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="portal-free-name">Responsável pelo envio *</Label>
                    <Input
                      id="portal-free-name"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Nome completo"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="portal-free-email">E-mail *</Label>
                    <Input
                      id="portal-free-email"
                      type="email"
                      value={senderEmail}
                      onChange={(e) => setSenderEmail(e.target.value)}
                      placeholder="preposto@empresa.com.br"
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Lista linha a linha */}
            <div className="space-y-3">
              {docs.map((doc) => {
                const reviewMeta = REVIEW_STATUS_META[doc.review_status];
                const isLocked =
                  doc.review_status === 'aprovado'
                  || doc.review_status === 'nao_se_aplica'
                  || ['anexado_suap', 'concluido'].includes(portal.status);
                const isUploading = uploadingDocId === doc.id;
                const isMarking = markingDocId === doc.id;
                const isSheet = Boolean(doc.file_name && isSpreadsheetFile(doc.file_name, doc.mime_type));
                const sentInDoc = doc.enviado_em_documento_id ? docsById.get(doc.enviado_em_documento_id) : undefined;
                const usedByOthers = docs.some((d) => d.enviado_em_documento_id === doc.id);
                const referenceOptions = docs.filter(
                  (d) => d.id !== doc.id && Boolean(d.file_name) && !d.enviado_em_documento_id,
                );
                const isPickingSentInOther = Boolean(pickingSentInOther[doc.id]) && !sentInDoc && referenceOptions.length > 1;
                const isSentInOtherChecked = Boolean(sentInDoc) || isPickingSentInOther;
                const canChangeSentInDoc =
                  !isLocked
                  && Boolean(sentInDoc)
                  && referenceOptions.length > 1
                  && referenceOptions.some((o) => o.id === sentInDoc?.id);
                const sentInOtherCheckboxId = `sent-in-other-${doc.id}`;

                return (
                  <Card
                    key={doc.id}
                    className={
                      doc.review_status === 'rejeitado'
                        ? 'border-destructive/40 bg-card shadow-card'
                        : 'border-border bg-card shadow-card'
                    }
                  >
                    <CardContent className="p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="min-w-0 text-base font-bold text-foreground">
                          <span className="mr-2 font-mono text-xs font-bold text-muted-foreground">#{doc.sort_order}</span>
                          <span>{doc.titulo}</span>
                        </h3>
                        <Badge variant={reviewMeta.variant} className="shrink-0">
                          {reviewMeta.label}
                        </Badge>
                      </div>

                      {doc.review_status === 'rejeitado' && doc.review_note && (
                        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                          <strong>Ajuste solicitado pelo fiscal:</strong> {doc.review_note}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                        <div className="min-w-0">
                          {sentInDoc ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <Link2 className="h-4 w-4 text-primary shrink-0" />
                              <span className="text-foreground">Enviado junto com</span>
                              {canChangeSentInDoc ? (
                                <Select
                                  key={`linked-${doc.id}`}
                                  value={sentInDoc.id}
                                  disabled={isMarking || isUploading}
                                  onValueChange={(value) => void handleMarkSentInOther(doc, value)}
                                >
                                  <SelectTrigger
                                    aria-label={`Item que contém o arquivo de ${doc.titulo}`}
                                    className="h-8 w-auto min-w-[200px] max-w-[280px] text-xs"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {referenceOptions.map((option) => (
                                      <SelectItem key={option.id} value={option.id} className="text-xs">
                                        #{option.sort_order} {option.titulo}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <strong className="text-foreground">
                                  #{sentInDoc.sort_order} {sentInDoc.titulo}
                                </strong>
                              )}
                            </div>
                          ) : isPickingSentInOther ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <Link2 className="h-4 w-4 text-primary shrink-0" />
                              <span className="text-foreground">Enviado junto com</span>
                              <Select
                                key={`picking-${doc.id}`}
                                value=""
                                defaultOpen
                                disabled={isMarking || isUploading}
                                onValueChange={(value) => void handleMarkSentInOther(doc, value)}
                              >
                                <SelectTrigger
                                  aria-label={`Item que contém o arquivo de ${doc.titulo}`}
                                  className="h-8 w-auto min-w-[200px] max-w-[280px] text-xs"
                                >
                                  <SelectValue placeholder="Escolha o item..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {referenceOptions.map((option) => (
                                    <SelectItem key={option.id} value={option.id} className="text-xs">
                                      #{option.sort_order} {option.titulo}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          ) : doc.file_name ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {isSheet ? (
                                <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" />
                              ) : (
                                <FileText className="h-4 w-4 text-primary shrink-0" />
                              )}
                              <span className="font-medium text-foreground truncate max-w-[260px]">{doc.file_name}</span>
                              <span className="font-mono text-muted-foreground">
                                {formatBytes(doc.byte_size)} · v{doc.version_number}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-primary"
                                onClick={() => void handleDownloadOwnFile(doc)}
                              >
                                <Download className="mr-1 h-3.5 w-3.5" />
                                Conferir arquivo
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Nenhum arquivo anexado nesta linha.</span>
                          )}
                        </div>

                        {isLocked ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                            <Lock className="h-3.5 w-3.5" />
                            {doc.review_status === 'aprovado' ? 'Conferido e aprovado' : 'Bloqueado'}
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-3">
                            {!usedByOthers && (Boolean(sentInDoc) || referenceOptions.length > 0) && (
                              <div className="inline-flex items-center gap-2">
                                <Checkbox
                                  id={sentInOtherCheckboxId}
                                  checked={isSentInOtherChecked}
                                  disabled={isMarking || isUploading}
                                  onCheckedChange={(checked) => {
                                    const nextChecked = checked === true;
                                    if (!nextChecked) {
                                      setPickingSentInOther((prev) => {
                                        if (!prev[doc.id]) return prev;
                                        const next = { ...prev };
                                        delete next[doc.id];
                                        return next;
                                      });
                                      if (sentInDoc) {
                                        void handleMarkSentInOther(doc, null);
                                      }
                                      return;
                                    }
                                    if (referenceOptions.length === 1) {
                                      void handleMarkSentInOther(doc, referenceOptions[0].id);
                                      return;
                                    }
                                    setPickingSentInOther((prev) => ({ ...prev, [doc.id]: true }));
                                  }}
                                />
                                <label
                                  htmlFor={sentInOtherCheckboxId}
                                  className={`inline-flex items-center gap-1.5 text-xs select-none ${
                                    isMarking || isUploading
                                      ? 'cursor-not-allowed opacity-50 text-muted-foreground'
                                      : 'cursor-pointer text-muted-foreground hover:text-foreground'
                                  }`}
                                >
                                  <span>Já enviei em outro item</span>
                                  {isMarking && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
                                </label>
                              </div>
                            )}
                            <label className="inline-flex cursor-pointer">
                              <input
                                type="file"
                                className="sr-only"
                                accept={acceptAttributeFor(doc.formatos_aceitos)}
                                disabled={isUploading}
                                aria-label={`Enviar arquivo para ${doc.titulo}`}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  void handleFileSelected(doc, file);
                                }}
                              />
                              <span className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90">
                                {isUploading ? (
                                  <>
                                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                    Enviando...
                                  </>
                                ) : (
                                  <>
                                    <Upload className="mr-1.5 h-3.5 w-3.5" />
                                    {doc.file_name ? 'Substituir arquivo' : 'Anexar arquivo'}
                                  </>
                                )}
                              </span>
                            </label>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Rodapé de conclusão */}
            <Card className="border-border bg-card shadow-card">
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-foreground">
                    Progresso: {completedCount} de {docs.length} itens enviados
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Ao concluir, o fiscal receberá os documentos para conferência e emissão do IMR.
                  </p>
                </div>
                <Button type="button" onClick={handleFinalize} disabled={!canFinalize || finalizing}>
                  {finalizing ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 h-4 w-4" />
                  )}
                  Concluir envio para conferência
                </Button>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
