import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, FileText, Loader2, RotateCcw, SkipForward, Sparkles, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useData } from '@/contexts/DataContext';
import type { DespachoModelo } from '@/lib/despachoModelo';
import { buildDespachoLiquidacaoHtml, buildResolvedContextFromSuapProcess, inferDespachoFinalidade } from '@/lib/documentGeneration';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import { buildSuapCloneUrl, type SuapCloneAutomationMode } from '@/lib/suapCloneAutomation';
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

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  processos: SuapProcesso[];
  queue: DispatchQueueState | null;
  onQueueChange: (queue: DispatchQueueState | null) => void;
  /** Campus e textos do servidor (extensão); sem ele, vale o modelo padrão do SIAGES. */
  despachoModelo?: DespachoModelo;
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

export function SuapDocumentGeneratorDialog({ open, onOpenChange, processos, queue, onQueueChange, despachoModelo, acao, embedded = false }: Props) {
  const withFinalidade = <T extends { finalidade: ManualDespachoFields['finalidade'] }>(fields: T): T => (acao?.finalidade ? { ...fields, finalidade: acao.finalidade } : fields);
  const { empenhos, contratos, contratosEmpenhos } = useData();
  const [isResolving, setIsResolving] = useState(false);
  const resolvingProcessId = useRef<string | null>(null);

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
          html: buildDespachoLiquidacaoHtml(context, despachoModelo, acao?.finalidade),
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
  }, [acao, contratos, contratosEmpenhos, currentItem, despachoModelo, empenhos, isAssisted, onQueueChange, open, processo, queue]);

  useEffect(() => {
    if (!open || !queue || !currentItem || (!processo && !currentItem.standalone) || isAssisted || currentItem.manualFields) return;
    onQueueChange(updateCurrentItem(queue, { manualFields: withFinalidade(processo ? createManualDespachoFields(processo) : createStandaloneManualDespachoFields()) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- withFinalidade depende só de acao.
  }, [acao, currentItem, isAssisted, onQueueChange, open, processo, queue]);

  const move = (direction: -1 | 1) => {
    if (!queue) return;
    onQueueChange({
      ...queue,
      currentIndex: Math.max(0, Math.min(queue.items.length - 1, queue.currentIndex + direction)),
    });
  };

  const changeManualField = <K extends keyof ManualDespachoFields>(key: K, value: ManualDespachoFields[K]) => {
    if (!queue || !manualFields) return;
    onQueueChange(updateCurrentItem(queue, { manualFields: { ...manualFields, [key]: value } }));
  };

  const generateManual = () => {
    if (!queue || !manualFields) return;
    onQueueChange(updateCurrentItem(queue, { html: buildManualDespachoHtml(manualFields, despachoModelo), status: 'pending', error: undefined }));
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
                  onChange={changeManualField}
                  onGenerate={generateManual}
                  title=""
                  submitLabel="Aplicar modelo"
                />
              ) : null
            ) : manualFields ? (
              <ManualDespachoForm fields={manualFields} onChange={changeManualField} onGenerate={generateManual} />
            ) : null}
          </section>

          <section aria-label="Previa editavel do despacho" className="relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-border-default/70 bg-background/60 shadow-sm">
            {currentItem.html ? (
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
  onChange,
  onGenerate,
  title = 'Preenchimento manual',
  description,
  submitLabel = 'Gerar despacho',
}: {
  fields: ManualDespachoFields;
  onChange: <K extends keyof ManualDespachoFields>(key: K, value: ManualDespachoFields[K]) => void;
  onGenerate: () => void;
  title?: string;
  description?: string;
  submitLabel?: string;
}) {
  const noFavorecido = ['auxilio-transporte', 'pafe', 'auxilio-moradia'].includes(fields.finalidade);
  return (
    <div className="space-y-2">
      {title || description ? (
        <div className="space-y-1">
          {title ? <p className="flex items-center gap-2 text-xs font-semibold text-text-primary"><Sparkles className="h-3.5 w-3.5 text-amber-500" /> {title}</p> : null}
          {description ? <p className="text-xs leading-5 text-text-secondary">{description}</p> : null}
        </div>
      ) : null}
      <div className="space-y-1"><Label className="text-xs">Finalidade</Label><Select value={fields.finalidade} onValueChange={(value) => onChange('finalidade', value as ManualDespachoFields['finalidade'])}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="servico">Servi&ccedil;o</SelectItem><SelectItem value="aquisicao">Aquisi&ccedil;&atilde;o</SelectItem><SelectItem value="projeto">Projeto</SelectItem><SelectItem value="bolsa-sem-projeto">Bolsa sem projeto</SelectItem><SelectItem value="auxilio-transporte">Auxílio-transporte</SelectItem><SelectItem value="pafe">PAFE</SelectItem><SelectItem value="auxilio-moradia">Auxílio-moradia</SelectItem></SelectContent></Select></div>
      <div className="space-y-1"><Label className="text-xs">Processo (opcional)</Label><Input className="h-8 text-xs" value={fields.processo} onChange={(event) => onChange('processo', event.target.value)} /></div>
      {!noFavorecido ? <div className="space-y-1"><Label className="text-xs">Favorecido</Label><Input className="h-8 text-xs" value={fields.favorecido} onChange={(event) => onChange('favorecido', event.target.value)} /></div> : null}
      {fields.finalidade === 'servico' || fields.finalidade === 'aquisicao' ? <div className="space-y-1"><Label className="text-xs">Descrição</Label><Textarea rows={2} className="min-h-[58px] text-xs" value={fields.descricao} onChange={(event) => onChange('descricao', event.target.value)} /></div> : null}
      {fields.finalidade === 'projeto' ? <><div className="space-y-1"><Label className="text-xs">Projeto</Label><Input className="h-8 text-xs" value={fields.projeto} onChange={(event) => onChange('projeto', event.target.value)} /></div><div className="space-y-1"><Label className="text-xs">Edital</Label><Input className="h-8 text-xs" value={fields.edital} onChange={(event) => onChange('edital', event.target.value)} /></div></> : null}
      <div className="space-y-1"><Label className="text-xs">Valor (R$)</Label><Input className="h-8 text-xs" value={fields.valor} onChange={(event) => onChange('valor', event.target.value)} /></div>
      <div className="space-y-1"><Label className="text-xs">Empenho(s)</Label><Input className="h-8 text-xs" value={fields.empenho} onChange={(event) => onChange('empenho', event.target.value)} /></div>
      <Button type="button" size="sm" className="mt-1 w-full" onClick={onGenerate}>{submitLabel}</Button>
    </div>
  );
}
