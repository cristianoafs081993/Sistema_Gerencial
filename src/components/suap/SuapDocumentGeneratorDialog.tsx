import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, FileText, Loader2, Pencil, Plus, RotateCcw, Save, SkipForward, Sparkles, Trash2, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useData } from '@/contexts/DataContext';
import {
  buildCustomDespachoHtml,
  DESPACHO_FINALIDADE_LABELS,
  DESPACHO_FINALIDADES,
  DESPACHO_TEMPLATE_DEFAULTS,
  DESPACHO_VARIABLES,
  isBuiltInDespachoCustomized,
  resolveBuiltInDespachoTemplate,
  resolveDespachoCampus,
  type DespachoCustomModelo,
  type DespachoEditableTemplate,
  type DespachoFinalidadeModelo,
  type DespachoModelo,
  type DespachoVariables,
} from '@/lib/despachoModelo';
import { buildDespachoLiquidacaoHtml, buildResolvedContextFromSuapProcess, inferDespachoFinalidade } from '@/lib/documentGeneration';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import { buildSuapCloneUrl } from '@/lib/suapCloneAutomation';
import { despachoAcaoDocumento, type SuapExtensionDespachoAcao } from '@/lib/suapExtensionDispatch';
import {
  buildManualDespachoHtml,
  createManualDespachoFields,
  createManualDespachoFieldsFromResolvedContext,
  isAiAssistedDispatch,
  createStandaloneManualDespachoFields,
  type DispatchQueueState,
  type ManualDespachoFields,
} from '@/lib/suapDispatchGeneration';
import type { SuapProcesso } from '@/types';

const WEB_DESPACHO_MODELS_STORAGE_KEY = 'siages-despacho-modelos-web:v1';

type WebStoredModels = {
  overrides: Partial<Record<DespachoFinalidadeModelo, DespachoEditableTemplate>>;
  custom: DespachoCustomModelo[];
};

function readWebStoredModels(): WebStoredModels {
  try {
    const raw = window.localStorage.getItem(WEB_DESPACHO_MODELS_STORAGE_KEY);
    if (!raw) return { overrides: {}, custom: [] };
    const parsed = JSON.parse(raw) as Partial<WebStoredModels>;
    return {
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
    };
  } catch {
    return { overrides: {}, custom: [] };
  }
}

function writeWebStoredModels(next: WebStoredModels) {
  try {
    window.localStorage.setItem(WEB_DESPACHO_MODELS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Armazenamento indisponível.
  }
}

type ModelEditorDraft =
  | { kind: 'builtin'; finalidade: DespachoFinalidadeModelo; destinatario: string; assunto: string; texto: string }
  | { kind: 'custom'; id?: string; nome: string; destinatario: string; assunto: string; texto: string };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  processos: SuapProcesso[];
  queue: DispatchQueueState | null;
  onQueueChange: (queue: DispatchQueueState | null) => void;
  /** Campus e textos do servidor (extensão); sem ele, vale o modelo padrão do SIAGES. */
  despachoModelo?: DespachoModelo;
  /** Novos modelos de despacho criados pelo usuário. */
  customModels?: DespachoCustomModelo[];
  onSaveBuiltInModel?: (finalidade: DespachoFinalidadeModelo, template: DespachoEditableTemplate) => Promise<DespachoModelo | void>;
  onRestoreBuiltInModel?: (finalidade: DespachoFinalidadeModelo) => Promise<DespachoModelo | void>;
  onSaveCustomModel?: (model: Omit<DespachoCustomModelo, 'id'> & { id?: string }) => Promise<DespachoCustomModelo>;
  onDeleteCustomModel?: (id: string) => Promise<void>;
  /** Etapa de fluxo da extensão: modelo fixo, documento modelo do SUAP, campos e próxima etapa. */
  acao?: SuapExtensionDespachoAcao;
  /** Renderiza em tela cheia dentro do iframe do SUAP, sem modal duplicado. */
  embedded?: boolean;
};

const updateCurrentItem = (
  queue: DispatchQueueState,
  patch: Partial<DispatchQueueState['items'][number]>,
): DispatchQueueState => ({
  ...queue,
  items: queue.items.map((item, index) => index === queue.currentIndex ? { ...item, ...patch } : item),
});

export function SuapDocumentGeneratorDialog({
  open,
  onOpenChange,
  processos,
  queue,
  onQueueChange,
  despachoModelo,
  customModels,
  onSaveBuiltInModel,
  onRestoreBuiltInModel,
  onSaveCustomModel,
  onDeleteCustomModel,
  acao,
  embedded = false,
}: Props) {
  const withFinalidade = <T extends { finalidade: ManualDespachoFields['finalidade'] }>(fields: T): T => (acao?.finalidade ? { ...fields, finalidade: acao.finalidade } : fields);
  const { empenhos, contratos, contratosEmpenhos } = useData();
  const [isResolving, setIsResolving] = useState(false);
  const [webModels, setWebModels] = useState<WebStoredModels>(() => (customModels === undefined && !onSaveBuiltInModel ? readWebStoredModels() : { overrides: {}, custom: [] }));
  const [modelEditor, setModelEditor] = useState<ModelEditorDraft | null>(null);
  const [isSavingModel, setIsSavingModel] = useState(false);
  const resolvingProcessId = useRef<string | null>(null);

  const effectiveDespachoModelo = useMemo<DespachoModelo | undefined>(() => {
    if (onSaveBuiltInModel || Object.keys(webModels.overrides).length === 0) return despachoModelo;
    return {
      ...despachoModelo,
      modelos: {
        ...despachoModelo?.modelos,
        ...webModels.overrides,
      },
    };
  }, [despachoModelo, onSaveBuiltInModel, webModels.overrides]);

  const effectiveCustomModels = useMemo<DespachoCustomModelo[]>(
    () => (customModels !== undefined ? customModels : webModels.custom),
    [customModels, webModels.custom],
  );

  const currentItem = queue?.items[queue.currentIndex] || null;
  const processo = useMemo(() => currentItem?.standalone ? null : processos.find((item) => item.id === currentItem?.processId) || null, [currentItem?.processId, currentItem?.standalone, processos]);
  const latestOpenRef = useRef(open);
  const currentProcessIdRef = useRef<string | null>(currentItem?.processId || null);
  latestOpenRef.current = open;
  currentProcessIdRef.current = currentItem?.processId || null;
  const isAssisted = Boolean(processo && isAiAssistedDispatch(processo));
  const manualFields = currentItem?.manualFields || (processo ? withFinalidade(createManualDespachoFields(processo)) : currentItem?.standalone ? withFinalidade(createStandaloneManualDespachoFields()) : null);
  const isLast = Boolean(queue && queue.currentIndex === queue.items.length - 1);
  const isFirst = !queue || queue.currentIndex === 0;
  const pendingCount = queue?.items.filter((item) => item.status === 'pending').length || 0;

  useEffect(() => {
    if (!open || !queue || !currentItem || !processo || !isAssisted || currentItem.html || currentItem.error || resolvingProcessId.current === processo.id) {
      return;
    }

    resolvingProcessId.current = processo.id;
    setIsResolving(true);
    void buildResolvedContextFromSuapProcess(processo, { empenhos, contratos, contratosEmpenhos })
      .then((context) => {
        if (!latestOpenRef.current || currentProcessIdRef.current !== processo.id) return;
        onQueueChange(updateCurrentItem(queue, {
          html: buildDespachoLiquidacaoHtml(context, effectiveDespachoModelo, acao?.finalidade),
          finalidade: acao?.finalidade || inferDespachoFinalidade(context),
          manualFields: currentItem.manualFields || withFinalidade(createManualDespachoFieldsFromResolvedContext(context)),
        }));
      })
      .catch((error) => {
        if (!latestOpenRef.current || currentProcessIdRef.current !== processo.id) return;
        onQueueChange(updateCurrentItem(queue, {
          status: 'error',
          error: error instanceof Error ? error.message : 'Nao foi possivel montar o contexto do processo.',
        }));
      })
      .finally(() => {
        if (resolvingProcessId.current === processo.id) {
          resolvingProcessId.current = null;
          setIsResolving(false);
        }
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- withFinalidade depende só de acao.
  }, [acao, contratos, contratosEmpenhos, currentItem, effectiveDespachoModelo, empenhos, isAssisted, onQueueChange, open, processo, queue]);

  useEffect(() => {
    if (!open || !queue || !currentItem || (!processo && !currentItem.standalone) || isAssisted || currentItem.manualFields) return;
    onQueueChange(updateCurrentItem(queue, { manualFields: withFinalidade(processo ? createManualDespachoFields(processo) : createStandaloneManualDespachoFields()) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- withFinalidade depende só de acao.
  }, [acao, currentItem, isAssisted, onQueueChange, open, processo, queue]);

  const move = (direction: -1 | 1) => {
    if (!queue) return;
    setModelEditor(null);
    onQueueChange({
      ...queue,
      currentIndex: Math.max(0, Math.min(queue.items.length - 1, queue.currentIndex + direction)),
    });
  };

  const changeManualField = <K extends keyof ManualDespachoFields>(key: K, value: ManualDespachoFields[K]) => {
    if (!queue || !manualFields) return;
    onQueueChange(updateCurrentItem(queue, { manualFields: { ...manualFields, [key]: value } }));
  };

  const renderHtmlForFields = (
    fields: ManualDespachoFields,
    modeloOverride: DespachoModelo | undefined = effectiveDespachoModelo,
    customList: DespachoCustomModelo[] = effectiveCustomModels,
  ) => {
    if (fields.customModelId) {
      const custom = customList.find((item) => item.id === fields.customModelId);
      if (custom) {
        const variables: DespachoVariables = {
          processo: fields.processo,
          favorecido: fields.favorecido.toUpperCase(),
          valor: fields.valor,
          empenho: fields.empenho.toUpperCase(),
          objeto: fields.descricao,
          contrato: processo?.contrato,
          projeto: fields.projeto,
          edital: fields.edital,
        };
        return buildCustomDespachoHtml(custom, variables, resolveDespachoCampus(modeloOverride));
      }
    }
    return buildManualDespachoHtml(fields, modeloOverride);
  };

  const selectModelValue = (value: string) => {
    if (!queue || !manualFields) return;
    if (value.startsWith('custom:')) {
      const id = value.slice('custom:'.length);
      const nextFields: ManualDespachoFields = { ...manualFields, customModelId: id };
      onQueueChange(updateCurrentItem(queue, { manualFields: nextFields }));
      return;
    }
    const nextFields: ManualDespachoFields = {
      ...manualFields,
      finalidade: value as ManualDespachoFields['finalidade'],
      customModelId: undefined,
    };
    onQueueChange(updateCurrentItem(queue, { manualFields: nextFields }));
  };

  const generateManual = () => {
    if (!queue || !manualFields) return;
    onQueueChange(updateCurrentItem(queue, {
      html: renderHtmlForFields(manualFields),
      status: 'pending',
      error: undefined,
    }));
  };

  const openEditCurrentModel = () => {
    if (!manualFields) return;
    if (manualFields.customModelId) {
      const custom = effectiveCustomModels.find((item) => item.id === manualFields.customModelId);
      if (custom) {
        setModelEditor({
          kind: 'custom',
          id: custom.id,
          nome: custom.nome,
          destinatario: custom.destinatario,
          assunto: custom.assunto,
          texto: custom.texto,
        });
        return;
      }
    }
    const currentTemplate = resolveBuiltInDespachoTemplate(effectiveDespachoModelo, manualFields.finalidade);
    setModelEditor({
      kind: 'builtin',
      finalidade: manualFields.finalidade,
      ...currentTemplate,
    });
  };

  const openNewModel = () => {
    const base = manualFields
      ? resolveBuiltInDespachoTemplate(effectiveDespachoModelo, manualFields.finalidade)
      : {
          destinatario: DESPACHO_TEMPLATE_DEFAULTS.servico.destinatario,
          assunto: DESPACHO_TEMPLATE_DEFAULTS.servico.assunto,
          texto: [
            DESPACHO_TEMPLATE_DEFAULTS.servico.corpo,
            DESPACHO_TEMPLATE_DEFAULTS.servico.encaminhamento,
            DESPACHO_TEMPLATE_DEFAULTS.servico.fecho,
          ].join('\n\n'),
        };
    setModelEditor({
      kind: 'custom',
      nome: '',
      destinatario: base.destinatario,
      assunto: base.assunto,
      texto: base.texto,
    });
  };

  const handleSaveModel = async (draft: ModelEditorDraft) => {
    if (!draft.texto.trim()) {
      toast.error('Escreva o texto do modelo.');
      return;
    }
    if (draft.kind === 'custom' && !draft.nome.trim()) {
      toast.error('Dê um nome ao modelo.');
      return;
    }

    setIsSavingModel(true);
    try {
      if (draft.kind === 'builtin') {
        const template: DespachoEditableTemplate = {
          destinatario: draft.destinatario.trim(),
          assunto: draft.assunto.trim(),
          texto: draft.texto.trim(),
        };
        let nextModelo: DespachoModelo | undefined;
        if (onSaveBuiltInModel) {
          nextModelo = (await onSaveBuiltInModel(draft.finalidade, template)) || {
            ...effectiveDespachoModelo,
            modelos: { ...effectiveDespachoModelo?.modelos, [draft.finalidade]: template },
          };
        } else {
          const nextWeb: WebStoredModels = {
            ...webModels,
            overrides: { ...webModels.overrides, [draft.finalidade]: template },
          };
          setWebModels(nextWeb);
          writeWebStoredModels(nextWeb);
          nextModelo = { ...effectiveDespachoModelo, modelos: { ...effectiveDespachoModelo?.modelos, [draft.finalidade]: template } };
        }
        if (queue && manualFields) {
          const nextFields: ManualDespachoFields = { ...manualFields, finalidade: draft.finalidade, customModelId: undefined };
          onQueueChange(updateCurrentItem(queue, {
            manualFields: nextFields,
            html: renderHtmlForFields(nextFields, nextModelo, effectiveCustomModels),
            status: 'pending',
            error: undefined,
          }));
        }
        setModelEditor(null);
        toast.success(`Modelo "${DESPACHO_FINALIDADE_LABELS[draft.finalidade]}" salvo.`);
        return;
      }

      const payload = {
        ...(draft.id ? { id: draft.id } : {}),
        nome: draft.nome.replace(/\s+/g, ' ').trim(),
        destinatario: draft.destinatario.trim(),
        assunto: draft.assunto.trim(),
        texto: draft.texto.trim(),
      };
      let saved: DespachoCustomModelo;
      let nextCustomList: DespachoCustomModelo[];
      if (onSaveCustomModel) {
        saved = await onSaveCustomModel(payload);
        nextCustomList = effectiveCustomModels.some((item) => item.id === saved.id)
          ? effectiveCustomModels.map((item) => (item.id === saved.id ? saved : item))
          : [...effectiveCustomModels, saved];
      } else {
        saved = {
          id: payload.id || `custom-${Date.now().toString(36)}`,
          nome: payload.nome,
          destinatario: payload.destinatario,
          assunto: payload.assunto,
          texto: payload.texto,
        };
        nextCustomList = webModels.custom.some((item) => item.id === saved.id)
          ? webModels.custom.map((item) => (item.id === saved.id ? saved : item))
          : [...webModels.custom, saved];
        const nextWeb: WebStoredModels = { ...webModels, custom: nextCustomList };
        setWebModels(nextWeb);
        writeWebStoredModels(nextWeb);
      }

      if (queue && manualFields) {
        const nextFields: ManualDespachoFields = { ...manualFields, customModelId: saved.id };
        onQueueChange(updateCurrentItem(queue, {
          manualFields: nextFields,
          html: renderHtmlForFields(nextFields, effectiveDespachoModelo, nextCustomList),
          status: 'pending',
          error: undefined,
        }));
      }
      setModelEditor(null);
      toast.success(draft.id ? `Modelo "${saved.nome}" atualizado.` : `Modelo "${saved.nome}" criado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o modelo.');
    } finally {
      setIsSavingModel(false);
    }
  };

  const handleRestoreBuiltIn = async (finalidade: DespachoFinalidadeModelo) => {
    setIsSavingModel(true);
    try {
      let nextModelo: DespachoModelo | undefined;
      if (onRestoreBuiltInModel) {
        nextModelo = (await onRestoreBuiltInModel(finalidade)) || {
          ...effectiveDespachoModelo,
          modelos: Object.fromEntries(Object.entries(effectiveDespachoModelo?.modelos || {}).filter(([key]) => key !== finalidade)),
        };
      } else {
        const nextOverrides = { ...webModels.overrides };
        delete nextOverrides[finalidade];
        const nextWeb: WebStoredModels = { ...webModels, overrides: nextOverrides };
        setWebModels(nextWeb);
        writeWebStoredModels(nextWeb);
        nextModelo = {
          ...despachoModelo,
          modelos: { ...despachoModelo?.modelos, ...nextOverrides },
        };
      }
      if (queue && manualFields) {
        const nextFields: ManualDespachoFields = { ...manualFields, finalidade, customModelId: undefined };
        onQueueChange(updateCurrentItem(queue, {
          manualFields: nextFields,
          html: renderHtmlForFields(nextFields, nextModelo, effectiveCustomModels),
          status: 'pending',
          error: undefined,
        }));
      }
      setModelEditor(null);
      toast.success(`Modelo "${DESPACHO_FINALIDADE_LABELS[finalidade]}" restaurado ao padrão.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível restaurar o modelo.');
    } finally {
      setIsSavingModel(false);
    }
  };

  const handleDeleteCustom = async (id: string) => {
    setIsSavingModel(true);
    try {
      let nextCustomList: DespachoCustomModelo[];
      if (onDeleteCustomModel) {
        await onDeleteCustomModel(id);
        nextCustomList = effectiveCustomModels.filter((item) => item.id !== id);
      } else {
        nextCustomList = webModels.custom.filter((item) => item.id !== id);
        const nextWeb: WebStoredModels = { ...webModels, custom: nextCustomList };
        setWebModels(nextWeb);
        writeWebStoredModels(nextWeb);
      }
      if (queue && manualFields) {
        const nextFields: ManualDespachoFields = { ...manualFields, customModelId: undefined };
        onQueueChange(updateCurrentItem(queue, {
          manualFields: nextFields,
          html: renderHtmlForFields(nextFields, effectiveDespachoModelo, nextCustomList),
          status: 'pending',
          error: undefined,
        }));
      }
      setModelEditor(null);
      toast.success('Modelo excluído.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível excluir o modelo.');
    } finally {
      setIsSavingModel(false);
    }
  };

  const updateHtml = (html: string) => {
    if (!queue) return;
    onQueueChange(updateCurrentItem(queue, { html }));
  };

  const copyCurrent = async () => {
    if (!queue || !currentItem?.html) return;
    try {
      const result = await copySuapDocumentToClipboard(currentItem.html);
      onQueueChange(updateCurrentItem(queue, { status: 'copied' }));
      toast.success(result === 'html' ? 'Despacho copiado.' : 'Despacho copiado em texto simples.');
    } catch {
      toast.error('Nao foi possivel copiar o despacho.');
    }
  };

  const cloneCurrent = () => {
    if (!queue || !currentItem?.html) return;
    // Etapa "modelo do processo" (grupo): o documento modelo segue a finalidade efetiva do despacho.
    const documento = despachoAcaoDocumento(acao, isAssisted ? currentItem.finalidade : manualFields?.finalidade);
    const url = buildSuapCloneUrl({
      documentType: 'despacho',
      html: currentItem.html,
      mode: 'review',
      templateId: documento.templateId,
      fields: documento.campos,
      flowToken: acao?.flowToken,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
    onQueueChange(updateCurrentItem(queue, { status: 'cloned' }));
    toast.success('Clone aberto para revisão no SUAP.');
  };

  const skipCurrent = () => {
    if (!queue) return;
    const nextQueue = updateCurrentItem(queue, { status: 'skipped' });
    onQueueChange(isLast ? nextQueue : { ...nextQueue, currentIndex: nextQueue.currentIndex + 1 });
  };

  const retryCurrent = () => {
    if (!queue) return;
    onQueueChange(updateCurrentItem(queue, { status: 'pending', error: undefined }));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen || pendingCount === 0 || window.confirm('Há documentos pendentes nesta fila. Deseja descartar o trabalho?')) {
      onOpenChange(nextOpen);
    }
  };

  const hasMultipleItems = Boolean(queue && queue.items.length > 1);
  const closeButton = embedded ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-7 w-7 text-muted-foreground hover:text-text-primary"
      aria-label="Fechar"
      onClick={() => handleOpenChange(false)}
    >
      <X className="h-4 w-4" />
    </Button>
  ) : null;

  const body = (
    <div className="relative min-h-0 flex-1 overflow-y-auto p-3.5">
      {!queue || !currentItem ? null : !processo && !currentItem.standalone ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
          {embedded ? <div className="absolute right-3 top-3">{closeButton}</div> : null}
          <TriangleAlert className="h-8 w-8 text-amber-500" />
          <p className="text-sm text-text-secondary">Este processo nao esta mais disponivel no espelho SUAP.</p>
        </div>
      ) : isResolving ? (
        <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-text-secondary">
          {embedded ? <div className="absolute right-3 top-3">{closeButton}</div> : null}
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> Montando despacho com os dados extraídos...
        </div>
      ) : (
        <div className="grid h-full gap-3.5 lg:grid-cols-[310px_minmax(0,1fr)]">
          <section className="flex flex-col gap-3 rounded-lg border border-border-default/70 bg-surface-subtle/30 p-3.5">
            <div className="flex items-center gap-2 border-b border-border-default/60 pb-2.5">
              <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <h1 className="font-ui text-sm font-semibold text-text-primary">Despacho de Liquidação</h1>
            </div>
            {currentItem.error ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                <p>{currentItem.error}</p>
                {isAssisted ? <Button type="button" variant="ghost" size="sm" className="mt-1.5 h-7 px-2 text-destructive" onClick={retryCurrent}><RotateCcw className="mr-1 h-3.5 w-3.5" /> Tentar novamente</Button> : null}
              </div>
            ) : null}
            {isAssisted ? (
              manualFields ? (
                <ManualDespachoForm
                  fields={manualFields}
                  customModels={effectiveCustomModels}
                  despachoModelo={effectiveDespachoModelo}
                  onChange={changeManualField}
                  onSelectModel={selectModelValue}
                  onEditModel={openEditCurrentModel}
                  onNewModel={openNewModel}
                  onGenerate={generateManual}
                  title=""
                  submitLabel="Aplicar modelo"
                />
              ) : null
            ) : manualFields ? (
              <ManualDespachoForm
                fields={manualFields}
                customModels={effectiveCustomModels}
                despachoModelo={effectiveDespachoModelo}
                onChange={changeManualField}
                onSelectModel={selectModelValue}
                onEditModel={openEditCurrentModel}
                onNewModel={openNewModel}
                onGenerate={generateManual}
              />
            ) : null}
          </section>

          <section aria-label="Previa editavel do despacho" className="suap-dispatch-editor-surface relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-border-default/70 bg-card shadow-sm">
            {modelEditor ? (
              <DespachoModelEditor
                draft={modelEditor}
                isSaving={isSavingModel}
                canRestore={modelEditor.kind === 'builtin' && isBuiltInDespachoCustomized(effectiveDespachoModelo, modelEditor.finalidade)}
                onChange={setModelEditor}
                onSave={() => void handleSaveModel(modelEditor)}
                onCancel={() => setModelEditor(null)}
                onRestore={modelEditor.kind === 'builtin' ? () => void handleRestoreBuiltIn(modelEditor.finalidade) : undefined}
                onDelete={modelEditor.kind === 'custom' && modelEditor.id ? () => void handleDeleteCustom(modelEditor.id as string) : undefined}
                closeButton={closeButton}
              />
            ) : currentItem.html ? (
              <RichTextEditor
                content={currentItem.html}
                onChange={updateHtml}
                highlightPendingFields
                highlightBracketPlaceholders
                placeholder="Edite o despacho..."
                toolbarRight={closeButton}
                contentClassName="min-h-[320px] px-6 py-4 font-serif text-[16px] leading-[1.6] text-foreground [&_.tiptap]:min-h-[320px] [&_.tiptap]:font-serif [&_.tiptap]:text-[16px] [&_.tiptap]:leading-[1.6] [&_.tiptap]:text-justify [&_.tiptap_p]:!my-0 [&_.tiptap_p]:!text-[16px] [&_.tiptap_p]:!leading-[1.6] [&_.tiptap_p]:!text-foreground [&_.tiptap_strong]:!text-foreground [&_.tiptap_em]:!text-foreground [&_.tiptap>p:nth-child(2)]:!mt-5 [&_.tiptap>p:nth-child(2)]:font-bold [&_.tiptap>p:nth-child(3)]:!mt-5 [&_.tiptap>p:nth-child(3)]:!mb-4 [&_.tiptap>p:nth-child(3)]:indent-[2cm] [&_.tiptap>p:last-child]:!mt-6"
              />
            ) : (
              <div className="flex min-h-[360px] flex-1 items-center justify-center text-sm text-text-muted">
                {embedded ? <div className="absolute right-2.5 top-2.5">{closeButton}</div> : null}
                Preencha os campos e gere a prévia do despacho.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );

  const footerActions = (
    <>
      <div className="flex items-center gap-2">
        {hasMultipleItems ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={isFirst || isResolving} onClick={() => move(-1)}>
              <ChevronLeft className="mr-1 h-4 w-4" /> Anterior
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={!queue || isLast || isResolving} onClick={() => move(1)}>
              Proximo <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={!queue || isResolving} onClick={skipCurrent}>
              <SkipForward className="mr-1 h-4 w-4" /> Pular
            </Button>
          </>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={!currentItem?.html} onClick={() => void copyCurrent()}>
          {currentItem?.status === 'copied' ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
          Copiar
        </Button>
        <Button type="button" size="sm" disabled={!currentItem?.html} onClick={cloneCurrent}>
          <ExternalLink className="mr-1 h-4 w-4" /> Clonar no SUAP
        </Button>
      </div>
    </>
  );

  if (embedded) {
    if (!open) return null;
    return (
      <main className="flex h-screen flex-col bg-surface-card text-text-primary font-ui">
        {body}
        <footer className="flex flex-row items-center justify-between border-t border-border-default/70 px-3.5 py-2.5">
          {footerActions}
        </footer>
      </main>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="grid h-[min(92vh,820px)] w-[min(96vw,1160px)] max-w-none grid-rows-[minmax(0,1fr)_auto] gap-0 overflow-hidden bg-surface-card p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Despacho de Liquidação</DialogTitle>
          <DialogDescription>
            {queue ? `${queue.currentIndex + 1} de ${queue.items.length} documento(s)` : 'Preparando fila'}
          </DialogDescription>
        </DialogHeader>
        {body}
        <DialogFooter className="flex-row items-center justify-between border-t border-border-default/70 px-3.5 py-2.5 sm:justify-between">
          {footerActions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ManualDespachoForm({
  fields,
  customModels,
  despachoModelo,
  onChange,
  onSelectModel,
  onEditModel,
  onNewModel,
  onGenerate,
  title = 'Preenchimento manual',
  description,
  submitLabel = 'Gerar despacho',
}: {
  fields: ManualDespachoFields;
  customModels: DespachoCustomModelo[];
  despachoModelo?: DespachoModelo;
  onChange: <K extends keyof ManualDespachoFields>(key: K, value: ManualDespachoFields[K]) => void;
  onSelectModel: (value: string) => void;
  onEditModel: () => void;
  onNewModel: () => void;
  onGenerate: () => void;
  title?: string;
  description?: string;
  submitLabel?: string;
}) {
  const isCustom = Boolean(fields.customModelId && customModels.some((item) => item.id === fields.customModelId));
  const selectedValue = isCustom ? `custom:${fields.customModelId}` : fields.finalidade;
  const noFavorecido = !isCustom && ['auxilio-transporte', 'pafe', 'auxilio-moradia'].includes(fields.finalidade);
  return (
    <div className="space-y-2">
      {title || description ? (
        <div className="space-y-1">
          {title ? <p className="flex items-center gap-2 text-xs font-semibold text-text-primary"><Sparkles className="h-3.5 w-3.5 text-amber-500" /> {title}</p> : null}
          {description ? <p className="text-xs leading-5 text-text-secondary">{description}</p> : null}
        </div>
      ) : null}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <Label className="text-xs">Finalidade</Label>
          <div className="flex items-center gap-0.5">
            <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]" onClick={onEditModel} title="Editar modelo selecionado">
              <Pencil className="h-3 w-3" /> Editar
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]" onClick={onNewModel} title="Criar novo modelo">
              <Plus className="h-3 w-3" /> Novo
            </Button>
          </div>
        </div>
        <Select value={selectedValue} onValueChange={onSelectModel}>
          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel className="text-[11px]">Modelos padrão</SelectLabel>
              {DESPACHO_FINALIDADES.map((id) => (
                <SelectItem key={id} value={id}>
                  {DESPACHO_FINALIDADE_LABELS[id]}
                  {isBuiltInDespachoCustomized(despachoModelo, id) ? ' (editado)' : ''}
                </SelectItem>
              ))}
            </SelectGroup>
            {customModels.length > 0 ? (
              <SelectGroup>
                <SelectLabel className="text-[11px]">Meus modelos</SelectLabel>
                {customModels.map((item) => (
                  <SelectItem key={item.id} value={`custom:${item.id}`}>{item.nome}</SelectItem>
                ))}
              </SelectGroup>
            ) : null}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1"><Label className="text-xs">Processo (opcional)</Label><Input className="h-8 text-xs" value={fields.processo} onChange={(event) => onChange('processo', event.target.value)} /></div>
      {!noFavorecido ? <div className="space-y-1"><Label className="text-xs">Favorecido</Label><Input className="h-8 text-xs" value={fields.favorecido} onChange={(event) => onChange('favorecido', event.target.value)} /></div> : null}
      {isCustom || fields.finalidade === 'servico' || fields.finalidade === 'aquisicao' ? <div className="space-y-1"><Label className="text-xs">Descrição</Label><Textarea rows={2} className="min-h-[58px] text-xs" value={fields.descricao} onChange={(event) => onChange('descricao', event.target.value)} /></div> : null}
      {!isCustom && fields.finalidade === 'projeto' ? <><div className="space-y-1"><Label className="text-xs">Projeto</Label><Input className="h-8 text-xs" value={fields.projeto} onChange={(event) => onChange('projeto', event.target.value)} /></div><div className="space-y-1"><Label className="text-xs">Edital</Label><Input className="h-8 text-xs" value={fields.edital} onChange={(event) => onChange('edital', event.target.value)} /></div></> : null}
      <div className="space-y-1"><Label className="text-xs">Valor (R$)</Label><Input className="h-8 text-xs" value={fields.valor} onChange={(event) => onChange('valor', event.target.value)} /></div>
      <div className="space-y-1"><Label className="text-xs">Empenho(s)</Label><Input className="h-8 text-xs" value={fields.empenho} onChange={(event) => onChange('empenho', event.target.value)} /></div>
      <Button type="button" size="sm" className="mt-1 w-full" onClick={onGenerate}>{submitLabel}</Button>
    </div>
  );
}

const DESPACHO_VARIABLE_ENTRIES = Object.entries(DESPACHO_VARIABLES) as Array<[keyof typeof DESPACHO_VARIABLES, string]>;

function DespachoModelEditor({
  draft,
  isSaving,
  canRestore,
  onChange,
  onSave,
  onCancel,
  onRestore,
  onDelete,
  closeButton,
}: {
  draft: ModelEditorDraft;
  isSaving: boolean;
  canRestore: boolean;
  onChange: (draft: ModelEditorDraft) => void;
  onSave: () => void;
  onCancel: () => void;
  onRestore?: () => void;
  onDelete?: () => void;
  closeButton: React.ReactNode;
}) {
  const lastFieldRef = useRef<'destinatario' | 'assunto' | 'texto'>('texto');
  const destRef = useRef<HTMLInputElement | null>(null);
  const assuntoRef = useRef<HTMLInputElement | null>(null);
  const textoRef = useRef<HTMLTextAreaElement | null>(null);

  const insertVariable = (varName: string) => {
    const token = `{${varName}}`;
    const key = lastFieldRef.current;
    const el = key === 'destinatario' ? destRef.current : key === 'assunto' ? assuntoRef.current : textoRef.current;
    const current = draft[key];
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? start;
    const nextValue = `${current.slice(0, start)}${token}${current.slice(end)}`;
    onChange({ ...draft, [key]: nextValue });
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange?.(start + token.length, start + token.length);
    });
  };

  const title = draft.kind === 'builtin'
    ? `Editar modelo — ${DESPACHO_FINALIDADE_LABELS[draft.finalidade]}`
    : draft.id
      ? `Editar modelo — ${draft.nome || 'Personalizado'}`
      : 'Novo modelo de despacho';

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
        <span className="truncate text-xs font-semibold text-text-primary">{title}</span>
        <div className="flex items-center gap-1.5">
          {canRestore && onRestore ? (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={isSaving} onClick={onRestore}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" /> Restaurar padrão
            </Button>
          ) : null}
          {onDelete ? (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive hover:text-destructive" disabled={isSaving} onClick={onDelete}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Excluir
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs" disabled={isSaving} onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" size="sm" className="h-7 px-2.5 text-xs" disabled={isSaving} onClick={onSave}>
            {isSaving ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}
            Salvar modelo
          </Button>
          {closeButton}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-4">
        {draft.kind === 'custom' ? (
          <div className="space-y-1">
            <Label htmlFor="despacho-model-nome" className="text-xs">Nome do modelo</Label>
            <Input
              id="despacho-model-nome"
              className="h-8 text-xs"
              maxLength={80}
              placeholder="Ex.: Despacho de diárias, Energia elétrica..."
              value={draft.nome}
              onChange={(event) => onChange({ ...draft, nome: event.target.value })}
            />
          </div>
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="despacho-model-dest" className="text-xs">Destinatário</Label>
            <Input
              id="despacho-model-dest"
              ref={destRef}
              className="h-8 text-xs"
              maxLength={300}
              value={draft.destinatario}
              onFocus={() => { lastFieldRef.current = 'destinatario'; }}
              onChange={(event) => onChange({ ...draft, destinatario: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="despacho-model-assunto" className="text-xs">Assunto</Label>
            <Input
              id="despacho-model-assunto"
              ref={assuntoRef}
              className="h-8 text-xs"
              maxLength={200}
              value={draft.assunto}
              onFocus={() => { lastFieldRef.current = 'assunto'; }}
              onChange={(event) => onChange({ ...draft, assunto: event.target.value })}
            />
          </div>
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-muted-foreground">Inserir variável no cursor</span>
          <div className="flex flex-wrap gap-1">
            {DESPACHO_VARIABLE_ENTRIES.map(([name, desc]) => (
              <button
                key={name}
                type="button"
                title={desc}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertVariable(name)}
                className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-text-primary transition-colors hover:border-primary hover:text-primary"
              >
                {`{${name}}`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col space-y-1">
          <Label htmlFor="despacho-model-texto" className="text-xs">Texto do despacho</Label>
          <Textarea
            id="despacho-model-texto"
            ref={textoRef}
            rows={7}
            maxLength={3800}
            className="min-h-[170px] flex-1 text-xs leading-relaxed"
            value={draft.texto}
            onFocus={() => { lastFieldRef.current = 'texto'; }}
            onChange={(event) => onChange({ ...draft, texto: event.target.value })}
          />
          <p className="text-[11px] text-muted-foreground">
            Use <code>**negrito**</code>, <code>[[ trecho opcional ]]</code> e uma linha em branco para separar parágrafos.
          </p>
        </div>
      </div>
    </div>
  );
}
