import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ImrChecklistItemsEditor, newImrChecklistItem } from '@/components/imr/ImrChecklistItemsEditor';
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

/** Modelos de checklist do campus: o padrão já vem preenchido ao configurar um contrato. */
export function ImrChecklistModelosDialog({ open, onOpenChange, campusUasg }: ImrChecklistModelosDialogProps) {
  const [modelos, setModelos] = useState<ImrChecklistModelo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(NEW_MODEL);
  const [nome, setNome] = useState('');
  const [padrao, setPadrao] = useState(false);
  const [items, setItems] = useState<ImrItemPadraoInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [editorKey, setEditorKey] = useState(0);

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
        const first = list.find((m) => m.padrao) || list[0] || null;
        loadForm(first, list.length === 0);
      })
      .catch((error) => {
        if (!active) return;
        toast.error(error instanceof Error ? error.message : 'Erro ao carregar os modelos.');
        setModelos([]);
        loadForm(null, true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, campusUasg, loadForm]);

  const handleSelect = (value: string) => {
    if (value === NEW_MODEL) {
      loadForm(null, modelos.length === 0);
      return;
    }
    const found = modelos.find((m) => m.id === value);
    if (found) loadForm(found, false);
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
      loadForm(list.find((m) => m.id === saved.id) || saved, false);
      toast.success('Modelo salvo.');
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
      const list = modelos.filter((m) => m.id !== current.id);
      setModelos(list);
      loadForm(list.find((m) => m.padrao) || list[0] || null, list.length === 0);
      toast.success('Modelo excluído.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao excluir o modelo.');
    }
  };

  const isNew = selectedId === NEW_MODEL;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-card px-4 py-4 sm:px-6">
          <DialogTitle>Modelos de checklist</DialogTitle>
          <DialogDescription>
            O modelo padrão já vem preenchido ao configurar um contrato, e lá você tira ou acrescenta documentos. Mudar um modelo não altera os contratos que já usam ele.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-6">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Carregando modelos...
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={selectedId} onValueChange={handleSelect}>
                  <SelectTrigger className="w-[280px] max-sm:min-w-0 max-sm:flex-1" aria-label="Modelo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {modelos.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.nome}
                        {m.padrao ? ' (padrão)' : ''}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW_MODEL}>Novo modelo</SelectItem>
                  </SelectContent>
                </Select>
                {!isNew && (
                  <Button type="button" variant="outline" size="sm" onClick={() => handleSelect(NEW_MODEL)}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Novo modelo
                  </Button>
                )}
              </div>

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
          <Button type="button" variant="outline" className={isNew ? 'ml-auto' : undefined} onClick={() => onOpenChange(false)} disabled={saving}>
            Fechar
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={saving || loading}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar modelo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
