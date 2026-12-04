import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { ImrDocumentoPreviewSheet } from '@/components/imr/ImrDocumentoPreviewSheet';
import { ImrLinkFornecedorDialog } from '@/components/imr/ImrLinkFornecedorDialog';
import {
  COMPETENCIA_STATUS_META,
  FORMATO_LABEL,
  PLANILHA_ACAO_LABEL,
  REVIEW_STATUS_META,
  SUAP_UPLOAD_STATUS_META,
  formatDateTimeBr,
  formatIsoDateBr,
} from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES,
  IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES,
  buildSuapQueueDocumentIds,
  computeCompetenciaSummary,
  formatBytes,
  formatCnpj,
  formatCompetenciaLabel,
  isSpreadsheetFile,
  shouldAttachDocumentToSuap,
  type ImrCompetencia,
  type ImrCompetenciaDocumento,
  type ImrDocumentoEvento,
  type ImrFormatoAceito,
  type ImrPlanilhaAcaoSuap,
  type ImrSuapUploadBatch,
} from '@/lib/imrDocumentacao';
import {
  imrDocumentacaoService,
  type SuapProcessCandidate,
} from '@/services/imrDocumentacaoService';

export default function ImrCompetenciaDetalhePage() {
  const { competenciaId } = useParams<{ competenciaId: string }>();
  const navigate = useNavigate();

  const [competencia, setCompetencia] = useState<ImrCompetencia | null>(null);
  const [eventos, setEventos] = useState<ImrDocumentoEvento[]>([]);
  const [latestBatch, setLatestBatch] = useState<ImrSuapUploadBatch | null>(null);
  const [loading, setLoading] = useState(true);

  const [suapNumero, setSuapNumero] = useState('');
  const [suapId, setSuapId] = useState('');
  const [savingProcess, setSavingProcess] = useState(false);
  const [processCandidates, setProcessCandidates] = useState<SuapProcessCandidate[]>([]);
  const [processPickerOpen, setProcessPickerOpen] = useState(false);

  const [autoAdvanceStep1, setAutoAdvanceStep1] = useState(true);
  const [startingUpload, setStartingUpload] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<ImrCompetenciaDocumento | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<ImrCompetenciaDocumento | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const [editingDoc, setEditingDoc] = useState<ImrCompetenciaDocumento | null>(null);
  const [addDocOpen, setAddDocOpen] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocInstrucoes, setNewDocInstrucoes] = useState('');
  const [newDocFormato, setNewDocFormato] = useState<ImrFormatoAceito>('ambos');
  const [newDocTipoSuap, setNewDocTipoSuap] = useState('Documentação Complementar');
  const [newDocConferenciaSuap, setNewDocConferenciaSuap] = useState('Cópia Simples');
  const [newDocAnexarSuap, setNewDocAnexarSuap] = useState(true);
  const [newDocObrigatorio, setNewDocObrigatorio] = useState(true);

  const loadData = useCallback(async () => {
    if (!competenciaId) return;
    setLoading(true);
    try {
      const detail = await imrDocumentacaoService.getCompetenciaDetalhe(competenciaId);
      setCompetencia(detail.competencia);
      setEventos(detail.eventos);
      setLatestBatch(detail.latestBatch);
      setSuapNumero(detail.competencia.suap_processo_numero || '');
      setSuapId(detail.competencia.suap_processo_id || '');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível carregar a competência.');
    } finally {
      setLoading(false);
    }
  }, [competenciaId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void imrDocumentacaoService.listSuapProcessCandidates().then(setProcessCandidates);
  }, []);

  const docs = useMemo(() => competencia?.documentos || [], [competencia?.documentos]);
  const summary = useMemo(() => computeCompetenciaSummary(docs), [docs]);
  const queueIds = useMemo(() => buildSuapQueueDocumentIds(docs), [docs]);

  const hasSuapTarget = Boolean(suapId.trim() || suapNumero.trim());
  const canStartSuapUpload = summary.allRequiredApproved && hasSuapTarget && queueIds.length > 0;

  const handleSaveSuapProcess = async () => {
    if (!competencia) return;
    setSavingProcess(true);
    try {
      await imrDocumentacaoService.updateCompetenciaSuapProcess(competencia.id, {
        suapProcessoNumero: suapNumero,
        suapProcessoId: suapId,
      });
      toast.success('Processo SUAP vinculado à competência.');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao salvar processo SUAP.');
    } finally {
      setSavingProcess(false);
    }
  };

  const handleApproveDoc = async (doc: ImrCompetenciaDocumento) => {
    try {
      await imrDocumentacaoService.reviewDocumento(doc.id, { status: 'aprovado' });
      toast.success(`Check OK registrado para "${doc.titulo}".`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao aprovar documento.');
    }
  };

  const handleRejectDoc = async (doc: ImrCompetenciaDocumento, note: string) => {
    try {
      await imrDocumentacaoService.reviewDocumento(doc.id, { status: 'rejeitado', note });
      toast.success(`Ajuste solicitado em "${doc.titulo}".`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao solicitar ajuste.');
    }
  };

  const handleNaoSeAplica = async (doc: ImrCompetenciaDocumento) => {
    try {
      await imrDocumentacaoService.reviewDocumento(doc.id, { status: 'nao_se_aplica' });
      toast.success(`"${doc.titulo}" marcado como não aplicável neste mês.`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao atualizar item.');
    }
  };

  const handleStartSuapUpload = async (onlyDocIds?: string[]) => {
    if (!competencia) return;
    if (!hasSuapTarget) {
      toast.error('Informe e salve o Processo SUAP antes de anexar.');
      return;
    }

    // Garante que alterações no input do processo já estejam persistidas
    if (
      suapNumero.trim() !== (competencia.suap_processo_numero || '').trim()
      || suapId.trim() !== (competencia.suap_processo_id || '').trim()
    ) {
      await imrDocumentacaoService.updateCompetenciaSuapProcess(competencia.id, {
        suapProcessoNumero: suapNumero,
        suapProcessoId: suapId,
      });
    }

    setStartingUpload(true);
    try {
      const { batch, convertedCount } = await imrDocumentacaoService.prepareAndStartSuapUploadBatch(competencia.id, {
        documentIds: onlyDocIds,
        autoAdvanceStep1,
      });

      const convertNote = convertedCount > 0 ? ` (${convertedCount} planilha(s) convertida(s) para PDF)` : '';
      toast.success(
        `Fila de ${batch.document_ids.length} documento(s) pronta${convertNote}. A extensão SIAGES abrirá o upload no SUAP.`,
      );
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao iniciar anexação no SUAP.');
    } finally {
      setStartingUpload(false);
    }
  };

  const handleSaveDocSuapConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    try {
      await imrDocumentacaoService.updateDocumentoSuapConfig(editingDoc.id, {
        obrigatorio: editingDoc.obrigatorio,
        anexar_no_suap: editingDoc.anexar_no_suap,
        planilha_acao_suap: editingDoc.planilha_acao_suap,
        suap_tipo_conferencia: editingDoc.suap_tipo_conferencia,
        suap_tipo_documento: editingDoc.suap_tipo_documento,
        suap_assunto: editingDoc.suap_assunto,
      });
      toast.success('Configuração SUAP da linha atualizada.');
      setEditingDoc(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao atualizar configuração.');
    }
  };

  const handleAddAvulso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competencia || !newDocTitle.trim()) return;
    try {
      await imrDocumentacaoService.addCompetenciaDocumentoAvulso(competencia.id, {
        titulo: newDocTitle,
        instrucoes: newDocInstrucoes,
        formatos_aceitos: newDocFormato,
        obrigatorio: newDocObrigatorio,
        anexar_no_suap: newDocAnexarSuap,
        suap_tipo_documento: newDocTipoSuap,
        suap_tipo_conferencia: newDocConferenciaSuap,
      });
      toast.success('Linha adicionada à competência.');
      setAddDocOpen(false);
      setNewDocTitle('');
      setNewDocInstrucoes('');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao adicionar linha.');
    }
  };

  const handleRemoveAvulso = async (doc: ImrCompetenciaDocumento) => {
    if (!window.confirm(`Remover "${doc.titulo}" desta competência?`)) return;
    try {
      await imrDocumentacaoService.removeCompetenciaDocumento(doc.id);
      toast.success('Item removido.');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao remover item.');
    }
  };

  if (loading && !competencia) {
    return <PageLoadingSkeleton />;
  }

  if (!competencia) {
    return (
      <div className="space-y-4">
        <Button type="button" variant="outline" onClick={() => navigate('/imr-documentacao')}>
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          Voltar para Documentação IMR
        </Button>
        <SectionPanel title="Competência não encontrada">
          <p className="text-sm text-muted-foreground">O registro solicitado não existe ou pertence a outro campus/órgão.</p>
        </SectionPanel>
      </div>
    );
  }

  const compLabel = formatCompetenciaLabel(competencia.ano, competencia.mes);
  const statusMeta = COMPETENCIA_STATUS_META[competencia.status];

  return (
    <div className="space-y-5">
      <PageHeader compact title={`Contrato ${competencia.contrato?.contrato_numero || '-'} — ${compLabel.long}`} />

      <Card className="border-border bg-card shadow-card">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-0.5 shrink-0"
              onClick={() => navigate('/imr-documentacao')}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Voltar
            </Button>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  Contrato {competencia.contrato?.contrato_numero || '-'} — {compLabel.long}
                </h2>
                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
              </div>
              <p className="m-0 text-xs text-muted-foreground">
                {competencia.contrato?.fornecedor_nome}
                {competencia.contrato?.fornecedor_cnpj ? ` · CNPJ ${formatCnpj(competencia.contrato.fornecedor_cnpj)}` : ''}
                {` · Prazo ${formatIsoDateBr(competencia.prazo_entrega)}`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => setLinkDialogOpen(true)}>
              <Link2 className="mr-1.5 h-4 w-4" />
              Link do fornecedor
            </Button>
            <Button
              type="button"
              onClick={() => void handleStartSuapUpload()}
              disabled={!canStartSuapUpload || startingUpload}
            >
              {startingUpload ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="mr-1.5 h-4 w-4" />
              )}
              Anexar no SUAP ({queueIds.length})
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Resumo e Processo SUAP */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionPanel
          title="Conferência e Progresso"
          className="lg:col-span-1"
          actions={<Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>}
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Obrigatórios com check OK</span>
              <span className="font-mono font-bold">
                {summary.obrigatoriosAprovados}/{summary.obrigatorios}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Total de arquivos recebidos</span>
              <span className="font-mono font-semibold">
                {summary.enviados}/{summary.total}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Anexados no SUAP</span>
              <span className="font-mono font-semibold">
                {summary.anexadosSuap}/{summary.anexaveisSuap}
              </span>
            </div>
            {competencia.submission_protocol && (
              <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
                Protocolo do fornecedor: <strong className="font-mono">{competencia.submission_protocol}</strong> ({formatDateTimeBr(competencia.submitted_at)})
              </div>
            )}
            {!summary.allRequiredApproved && (
              <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  O botão <strong>Anexar no SUAP</strong> só é liberado após todos os documentos obrigatórios receberem Check (OK) ou Não se aplica.
                </span>
              </div>
            )}
          </div>
        </SectionPanel>

        <SectionPanel
          title="Destino no SUAP (como no atalho up)"
          description="Vincule o processo eletrônico do SUAP onde os documentos aprovados serão anexados em sequência."
          className="lg:col-span-2"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              <div className="space-y-1.5 sm:col-span-5">
                <Label htmlFor="imr-suap-nup">Número do Processo (NUP)</Label>
                <Input
                  id="imr-suap-nup"
                  value={suapNumero}
                  onChange={(e) => setSuapNumero(e.target.value)}
                  placeholder="23035.000123.2026-00"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="imr-suap-id">ID interno SUAP</Label>
                <Input
                  id="imr-suap-id"
                  value={suapId}
                  onChange={(e) => setSuapId(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex.: 498930"
                  className="font-mono"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-4">
                <Popover open={processPickerOpen} onOpenChange={setProcessPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" className="w-full sm:w-auto">
                      <Search className="mr-1.5 h-4 w-4" />
                      Buscar sincronizados
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[340px] p-0" align="end">
                    <Command>
                      <CommandInput placeholder="Buscar por NUP, ID, assunto ou contrato..." />
                      <CommandList>
                        <CommandEmpty>Nenhum processo encontrado.</CommandEmpty>
                        <CommandGroup>
                          {processCandidates.map((proc) => (
                            <CommandItem
                              key={proc.id}
                              value={`${proc.num_processo || ''} ${proc.suap_id} ${proc.assunto || ''} ${proc.beneficiario || ''}`}
                              onSelect={() => {
                                setSuapId(proc.suap_id);
                                setSuapNumero(proc.num_processo || '');
                                setProcessPickerOpen(false);
                              }}
                            >
                              <div className="space-y-0.5 text-xs">
                                <div className="font-mono font-bold">
                                  {proc.num_processo || `Processo #${proc.suap_id}`} (ID {proc.suap_id})
                                </div>
                                <div className="line-clamp-1 text-muted-foreground">
                                  {proc.assunto || proc.beneficiario || 'Sem assunto'}
                                </div>
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>

                <Button type="button" variant="secondary" onClick={handleSaveSuapProcess} disabled={savingProcess}>
                  {savingProcess && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Salvar
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <label className="flex items-center gap-2.5 text-xs font-medium text-foreground cursor-pointer">
                <Switch
                  checked={autoAdvanceStep1}
                  onCheckedChange={setAutoAdvanceStep1}
                  aria-label="Avançar automaticamente para assinatura no Passo 1 do SUAP"
                />
                Avançar automaticamente do Passo 1 (preenchimento) para o Passo 2 (Assinar Documento — você digita apenas a senha)
              </label>

              {latestBatch && (
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant={latestBatch.status === 'completed' ? 'success' : 'info'}>
                    Lote SUAP: {latestBatch.status === 'completed' ? 'Concluído' : `${summary.anexadosSuap}/${summary.anexaveisSuap} anexados`}
                  </Badge>
                  {latestBatch.status !== 'completed' && queueIds.length > 0 && (
                    <Button type="button" size="sm" variant="outline" onClick={() => void handleStartSuapUpload()}>
                      <RefreshCw className="mr-1 h-3.5 w-3.5" />
                      Retomar pendentes
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </SectionPanel>
      </div>

      {/* Checklist linha a linha */}
      <DataTablePanel
        title={`Documentos da competência (${docs.length})`}
        description="Confira cada linha enviada pelo fornecedor. Planilhas configuradas como conversão serão transformadas em PDF automaticamente ao anexar no SUAP."
        actions={
          <Button type="button" size="sm" variant="outline" onClick={() => setAddDocOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Adicionar linha
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Documento</TableHead>
              <TableHead>Arquivo recebido</TableHead>
              <TableHead>Configuração SUAP</TableHead>
              <TableHead>Conferência do Fiscal</TableHead>
              <TableHead>Status SUAP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {docs.map((doc) => {
              const reviewMeta = REVIEW_STATUS_META[doc.review_status];
              const suapMeta = SUAP_UPLOAD_STATUS_META[doc.suap_upload_status];
              const isSheet = Boolean(doc.file_name && isSpreadsheetFile(doc.file_name, doc.mime_type));
              const attachable = shouldAttachDocumentToSuap(doc);

              return (
                <TableRow key={doc.id}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{doc.sort_order}</TableCell>
                  <TableCell className="min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{doc.titulo}</span>
                      <Badge variant={doc.obrigatorio ? 'brand' : 'outline'} className="text-[10px]">
                        {doc.obrigatorio ? 'Obrigatório' : 'Opcional'}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {FORMATO_LABEL[doc.formatos_aceitos]}
                      </Badge>
                    </div>
                    {doc.instrucoes && (
                      <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{doc.instrucoes}</p>
                    )}
                    {doc.review_status === 'rejeitado' && doc.review_note && (
                      <div className="mt-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                        <strong>Ajuste solicitado:</strong> {doc.review_note}
                      </div>
                    )}
                  </TableCell>

                  <TableCell className="min-w-[200px]">
                    {doc.storage_path && doc.file_name ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                          {isSheet ? (
                            <FileSpreadsheet className="h-4 w-4 shrink-0 text-primary" />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0 text-primary" />
                          )}
                          <span className="truncate max-w-[210px]" title={doc.file_name}>
                            {doc.file_name}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-muted-foreground">
                          {formatBytes(doc.byte_size)} · v{doc.version_number} · {formatDateTimeBr(doc.uploaded_at)}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setPreviewDoc(doc)}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          Visualizar
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Aguardando envio</span>
                    )}
                  </TableCell>

                  <TableCell className="min-w-[200px] text-xs">
                    {doc.anexar_no_suap ? (
                      <div className="space-y-1">
                        <div className="font-medium text-foreground">
                          {doc.suap_tipo_documento} · {doc.suap_tipo_conferencia}
                        </div>
                        <div className="text-muted-foreground line-clamp-1" title={doc.suap_assunto}>
                          Assunto: {doc.suap_assunto}
                        </div>
                        {doc.formatos_aceitos !== 'pdf' && (
                          <div className="text-[11px] text-info">
                            Planilha: {PLANILHA_ACAO_LABEL[doc.planilha_acao_suap]}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Não anexar no SUAP</span>
                    )}
                    <div className="mt-1 flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setEditingDoc(doc)}
                      >
                        Editar metadados
                      </Button>
                      {!doc.item_padrao_id && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-destructive"
                          onClick={() => void handleRemoveAvulso(doc)}
                          title="Remover linha avulsa"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="min-w-[210px]">
                    <div className="space-y-2">
                      <Badge variant={reviewMeta.variant}>{reviewMeta.label}</Badge>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={doc.review_status === 'aprovado' ? 'default' : 'outline'}
                          className="h-7 px-2.5 text-xs"
                          disabled={!doc.storage_path || doc.review_status === 'aprovado'}
                          onClick={() => void handleApproveDoc(doc)}
                        >
                          <Check className="mr-1 h-3.5 w-3.5" />
                          OK
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs border-destructive/40 text-destructive hover:bg-destructive/10"
                          onClick={() => {
                            setRejectTarget(doc);
                            setRejectNote(doc.review_note || '');
                          }}
                        >
                          <XCircle className="mr-1 h-3.5 w-3.5" />
                          Ajuste
                        </Button>
                        {doc.review_status !== 'nao_se_aplica' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-muted-foreground"
                            onClick={() => void handleNaoSeAplica(doc)}
                            title="Não se aplica neste mês"
                          >
                            <Ban className="mr-1 h-3 w-3" />
                            N/A
                          </Button>
                        )}
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="min-w-[160px]">
                    <div className="space-y-1.5">
                      <Badge variant={suapMeta.variant}>{suapMeta.label}</Badge>
                      {doc.suap_uploaded_at && (
                        <div className="text-[11px] font-mono text-muted-foreground">
                          {formatDateTimeBr(doc.suap_uploaded_at)}
                        </div>
                      )}
                      {doc.suap_upload_error && (
                        <div className="text-[11px] text-destructive">{doc.suap_upload_error}</div>
                      )}
                      {doc.review_status === 'aprovado' && attachable && doc.suap_upload_status !== 'anexado' && hasSuapTarget && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleStartSuapUpload([doc.id])}
                          disabled={startingUpload}
                        >
                          <Send className="mr-1 h-3 w-3" />
                          Anexar este
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </DataTablePanel>

      {/* Histórico de eventos */}
      <SectionPanel title="Histórico de movimentações" description="Registro auditável de envios, conferências e anexações no SUAP.">
        {eventos.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum evento registrado até o momento.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {eventos.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="font-mono font-semibold text-foreground">{ev.event_type}</span>
                  <span className="text-muted-foreground">
                    por {ev.actor_name || ev.actor_email || ev.actor_type}
                  </span>
                </div>
                <span className="font-mono text-muted-foreground">{formatDateTimeBr(ev.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </SectionPanel>

      {/* Preview lateral */}
      <ImrDocumentoPreviewSheet
        documento={previewDoc}
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
        onApprove={handleApproveDoc}
        onReject={handleRejectDoc}
      />

      {/* Link do fornecedor */}
      <ImrLinkFornecedorDialog
        open={linkDialogOpen}
        onOpenChange={setLinkDialogOpen}
        competencia={competencia}
        onUpdated={loadData}
      />

      {/* Modal de pedido de ajuste */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Solicitar ajuste — {rejectTarget?.titulo}</DialogTitle>
            <DialogDescription>
              Descreva objetivamente o que o fornecedor precisa corrigir nesta linha.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Ex.: O comprovante enviado está ilegível / falta a guia do FGTS Digital."
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)} disabled={rejecting}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={rejecting}
              onClick={async () => {
                if (!rejectTarget || !rejectNote.trim()) {
                  toast.error('Informe o motivo do ajuste.');
                  return;
                }
                setRejecting(true);
                try {
                  await handleRejectDoc(rejectTarget, rejectNote.trim());
                  setRejectTarget(null);
                } finally {
                  setRejecting(false);
                }
              }}
            >
              {rejecting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Solicitar ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de edição de metadados SUAP da linha */}
      <Dialog
        open={Boolean(editingDoc)}
        onOpenChange={(open) => {
          if (!open) setEditingDoc(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Metadados SUAP — {editingDoc?.titulo}</DialogTitle>
            <DialogDescription>Ajuste os campos preenchidos automaticamente no formulário do SUAP para esta linha.</DialogDescription>
          </DialogHeader>
          {editingDoc && (
            <form onSubmit={handleSaveDocSuapConfig} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Tipo de documento (SUAP)</Label>
                <Input
                  list="imr-detalhe-tipos-doc"
                  value={editingDoc.suap_tipo_documento}
                  onChange={(e) => setEditingDoc({ ...editingDoc, suap_tipo_documento: e.target.value })}
                />
                <datalist id="imr-detalhe-tipos-doc">
                  {IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES.map((tipo) => (
                    <option key={tipo} value={tipo} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de conferência (SUAP)</Label>
                <Select
                  value={editingDoc.suap_tipo_conferencia}
                  onValueChange={(v) => setEditingDoc({ ...editingDoc, suap_tipo_conferencia: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Assunto no SUAP</Label>
                <Input
                  value={editingDoc.suap_assunto}
                  onChange={(e) => setEditingDoc({ ...editingDoc, suap_assunto: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Ação quando o arquivo for planilha</Label>
                <Select
                  value={editingDoc.planilha_acao_suap}
                  onValueChange={(v) => setEditingDoc({ ...editingDoc, planilha_acao_suap: v as ImrPlanilhaAcaoSuap })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="converter_pdf">Converter para PDF antes de anexar</SelectItem>
                    <SelectItem value="somente_conferencia">Somente conferência (não anexa)</SelectItem>
                    <SelectItem value="enviar_original">Enviar arquivo original</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap gap-6 pt-1 text-xs">
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <Checkbox
                    checked={editingDoc.obrigatorio}
                    onCheckedChange={(checked) => setEditingDoc({ ...editingDoc, obrigatorio: Boolean(checked) })}
                  />
                  Obrigatório
                </label>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <Checkbox
                    checked={editingDoc.anexar_no_suap}
                    onCheckedChange={(checked) => setEditingDoc({ ...editingDoc, anexar_no_suap: Boolean(checked) })}
                  />
                  Anexar no SUAP
                </label>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingDoc(null)}>
                  Cancelar
                </Button>
                <Button type="submit">Salvar alterações</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de linha avulsa */}
      <Dialog open={addDocOpen} onOpenChange={setAddDocOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar documento extra nesta competência</DialogTitle>
            <DialogDescription>Cria uma linha adicional apenas para esta entrega mensal.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddAvulso} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Nome do documento *</Label>
              <Input
                required
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="Ex.: Comprovante de Entrega de EPIs"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Instruções ao fornecedor</Label>
              <Input
                value={newDocInstrucoes}
                onChange={(e) => setNewDocInstrucoes(e.target.value)}
                placeholder="Orientação breve"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Formatos aceitos</Label>
                <Select value={newDocFormato} onValueChange={(v) => setNewDocFormato(v as ImrFormatoAceito)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="planilha">Planilha</SelectItem>
                    <SelectItem value="ambos">PDF ou Planilha</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de documento (SUAP)</Label>
                <Input value={newDocTipoSuap} onChange={(e) => setNewDocTipoSuap(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Conferência (SUAP)</Label>
              <Select value={newDocConferenciaSuap} onValueChange={setNewDocConferenciaSuap}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-6 text-xs">
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <Checkbox checked={newDocObrigatorio} onCheckedChange={(c) => setNewDocObrigatorio(Boolean(c))} />
                Obrigatório
              </label>
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <Checkbox checked={newDocAnexarSuap} onCheckedChange={(c) => setNewDocAnexarSuap(Boolean(c))} />
                Anexar no SUAP
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddDocOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Adicionar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
