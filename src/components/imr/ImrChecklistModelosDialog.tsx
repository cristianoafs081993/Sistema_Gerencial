import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, ListChecks, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ImrChecklistItemsEditor, newImrChecklistItem } from '@/components/imr/ImrChecklistItemsEditor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  checklistModeloToItems,
  IMR_CHECKLIST_PRESETS,
  type ImrChecklistModelo,
  type ImrItemPadraoInput,
  type ImrPresetKey,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';

const NEW_MODEL = '__novo__';

function presetItems(key: ImrPresetKey): ImrItemPadraoInput[] {
  return IMR_CHECKLIST_PRESETS[key].items.map((item, idx) => ({ ...item, sort_order: idx + 1 }));
}

interface ImrChecklistModelosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campusUasg: string;
}

/**
 * Modelos de checklist do campus: o padrão já vem preenchido ao adicionar um contrato.
 * Abre na lista de modelos; tocar num modelo (ou em "Novo modelo") abre os documentos dele.
 */
export function ImrChecklistModelosDialog({ open, onOpenChange, campusUasg }: ImrChecklistModelosDialogProps) {
  const [modelos, setModelos] = useState<ImrChecklistModelo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(NEW_MODEL);
  const [nome, setNome] = useState('');
  const [padrao, setPadrao] = useState(false);
  const [items, setItems] = useState<ImrItemPadraoInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [view, setView] = useState<'list' | 'edit'>('list');

  const loadForm = useCallback((modelo: ImrChecklistModelo | null, isFirst: boolean) => {
    setEditorKey((k) => k + 1);
    if (modelo) {
      setSelectedId(modelo.id);
      setNome(modelo.nome);
      setPadrao(modelo.padrao);
      setItems(checklistModeloToItems(modelo));
    } else {
      setSelectedId(NEW_MODEL);
      setNome(isFirst ? 'Checklist padrão' : '');
      setPadrao(isFirst);
      setItems(isFirst ? presetItems('demo') : [newImrChecklistItem(1)]);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    imrDocumentacaoService
      .listChecklistModelos(campusUasg)
      .then((list) => {
        if (!active) return;
        setModelos(list);
        setView('list');
      })
      .catch((error) => {
        if (!active) return;
        toast.error(error instanceof Error ? error.message : 'Erro ao carregar os modelos.');
        setModelos([]);
        setView('list');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, campusUasg]);

  const openModelo = (modelo: ImrChecklistModelo | null) => {
    loadForm(modelo, !modelo && modelos.length === 0);
    setView('edit');
  };

  const handleCopyPreset = (key: ImrPresetKey) => {
    setEditorKey((k) => k + 1);
    setItems(presetItems(key));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await imrDocumentacaoService.saveChecklistModelo(
        { id: selectedId === NEW_MODEL ? undefined : selectedId, nome, padrao, campus_uasg: campusUasg },
        items,
      );
      const list = await imrDocumentacaoService.listChecklistModelos(campusUasg);
      setModelos(list);
      setView('list');
      toast.success(`Modelo "${saved.nome || nome}" salvo.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao salvar o modelo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const current = modelos.find((m) => m.id === selectedId);
    if (!current) return;
    if (!window.confirm(`Excluir o modelo "${current.nome}"? Os contratos que já usaram ele não mudam.`)) return;
    try {
      await imrDocumentacaoService.deleteChecklistModelo(current.id);
      setModelos((prev) => prev.filter((m) => m.id !== current.id));
      setView('list');
      toast.success('Modelo excluído.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao excluir o modelo.');
    }
  };

  const isNew = selectedId === NEW_MODEL;
  const sortedModelos = [...modelos].sort(
    (a, b) => Number(b.padrao) - Number(a.padrao) || a.nome.localeCompare(b.nome, 'pt-BR'),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-card px-4 py-4 sm:px-6">
          {view === 'edit' ? (
            <>
              <button
                type="button"
                className="mb-1 inline-flex w-fit items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary"
                onClick={() => setView('list')}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Modelos de checklist
              </button>
              <DialogTitle>{isNew ? 'Novo modelo' : nome || 'Modelo'}</DialogTitle>
              <DialogDescription>
                Mudar um modelo não altera os contratos que já usam ele.
              </DialogDescription>
            </>
          ) : (
            <>
              <DialogTitle>Modelos de checklist</DialogTitle>
              <DialogDescription>
                O modelo padrão já vem preenchido ao adicionar um contrato. Toque num modelo para ver e editar os documentos.
              </DialogDescription>
            </>
          )}
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-6">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Carregando modelos...
            </div>
          ) : view === 'list' ? (
            sortedModelos.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <ListChecks className="h-8 w-8 text-muted-foreground" aria-hidden />
                <p className="m-0 text-sm text-muted-foreground">Nenhum modelo criado ainda.</p>
                <Button type="button" onClick={() => openModelo(null)}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  Criar o primeiro modelo
                </Button>
              </div>
            ) : (
              <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border p-0">
                {sortedModelos.map((m) => {
                  const total = m.itens?.length ?? 0;
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 bg-card px-3 py-3 text-left hover:bg-accent/50 sm:px-4"
                        onClick={() => openModelo(m)}
                        aria-label={`Abrir modelo ${m.nome}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{m.nome}</span>
                            {m.padrao && <Badge variant="success">Padrão</Badge>}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {total === 1 ? '1 documento' : `${total} documentos`}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="imr-modelo-nome">Nome do modelo *</Label>
                  <Input
                    id="imr-modelo-nome"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex.: Serviços com mão de obra exclusiva"
                  />
                </div>
                <label className="flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm">
                  <Checkbox
                    checked={padrao}
                    onCheckedChange={(checked) => setPadrao(Boolean(checked))}
                    aria-label="Usar como padrão"
                  />
                  Usar como padrão
                </label>
              </div>

              <div className="space-y-1">
                <h3 className="m-0 text-base font-bold text-foreground">Documentos ({items.length})</h3>
                <p className="m-0 text-xs text-muted-foreground">
                  Toque na engrenagem da linha para ajustar tipo, conferência e assunto no SUAP.
                </p>
              </div>

              <ImrChecklistItemsEditor
                key={editorKey}
                items={items}
                onChange={setItems}
                toolbar={
                  <Select value="" onValueChange={(v) => handleCopyPreset(v as ImrPresetKey)}>
                    <SelectTrigger className="w-[240px] max-sm:w-full" aria-label="Copiar de modelo pronto">
                      <SelectValue placeholder="Copiar de modelo pronto" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(IMR_CHECKLIST_PRESETS).map(([key, preset]) => (
                        <SelectItem key={key} value={key}>
                          {preset.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              />
            </>
          )}
        </div>

        <DialogFooter className="flex-row items-center gap-2 border-t border-border bg-card px-4 py-4 sm:px-6">
          {view === 'list' ? (
            <>
              <Button type="button" variant="outline" className="ml-auto" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
              {sortedModelos.length > 0 && (
                <Button type="button" onClick={() => openModelo(null)} disabled={loading}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  Novo modelo
                </Button>
              )}
            </>
          ) : (
            <>
              {!isNew && (
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto text-destructive hover:text-destructive"
                  onClick={() => void handleDelete()}
                  disabled={saving}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Excluir
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className={isNew ? 'ml-auto' : undefined}
                onClick={() => setView('list')}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="button" onClick={() => void handleSave()} disabled={saving || loading}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar modelo
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
