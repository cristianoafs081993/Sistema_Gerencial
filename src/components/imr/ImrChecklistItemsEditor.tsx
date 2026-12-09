import { Fragment, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Plus, Settings, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES,
  IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES,
  type ImrItemPadraoInput,
} from '@/lib/imrDocumentacao';

export function newImrChecklistItem(sortOrder: number): ImrItemPadraoInput {
  return {
    sort_order: sortOrder,
    titulo: '',
    instrucoes: '',
    formatos_aceitos: 'ambos',
    obrigatorio: true,
    anexar_no_suap: true,
    planilha_acao_suap: 'converter_pdf',
    suap_tipo_conferencia: 'Cópia Simples',
    suap_tipo_documento: 'Documentação Complementar',
    suap_assunto_template: '{documento} - {competencia}',
    ativo: true,
  };
}

interface ImrChecklistItemsEditorProps {
  items: ImrItemPadraoInput[];
  onChange: (items: ImrItemPadraoInput[]) => void;
  /** Controles extras à esquerda do botão "Adicionar linha" (ex.: seletor de modelo). */
  toolbar?: ReactNode;
}

/**
 * Editor das linhas de um checklist IMR (contrato ou modelo). Cada linha mostra só o nome do
 * documento; os metadados do SUAP ficam atrás da engrenagem da linha.
 */
export function ImrChecklistItemsEditor({ items, onChange, toolbar }: ImrChecklistItemsEditorProps) {
  const [openSuapIndex, setOpenSuapIndex] = useState<number | null>(null);

  const renumber = (list: ImrItemPadraoInput[]) => list.map((it, idx) => ({ ...it, sort_order: idx + 1 }));

  const updateItem = (index: number, patch: Partial<ImrItemPadraoInput>) => {
    onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setOpenSuapIndex((current) => {
      if (current === index) return target;
      if (current === target) return index;
      return current;
    });
    const next = items.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(renumber(next));
  };

  const addItem = () => {
    onChange([...items, newImrChecklistItem(items.length + 1)]);
    setOpenSuapIndex(items.length);
  };

  const removeItem = (index: number) => {
    setOpenSuapIndex((current) => {
      if (current === null || current < index) return current;
      if (current === index) return null;
      return current - 1;
    });
    onChange(renumber(items.filter((_, i) => i !== index)));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <Button type="button" variant="outline" size="sm" onClick={addItem}>
          <Plus className="mr-1.5 h-4 w-4" />
          Adicionar linha
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-8 px-2 text-center">#</TableHead>
              <TableHead className="px-2">Nome do documento *</TableHead>
              <TableHead className="w-px px-2 text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => {
              const rowKey = item.id || `new-${idx}`;
              const suapOpen = openSuapIndex === idx;
              const panelId = `imr-suap-panel-${idx}`;
              return (
                <Fragment key={rowKey}>
                  <TableRow className={suapOpen ? 'border-b-0 bg-muted/40 hover:bg-muted/40' : undefined}>
                    <TableCell className="px-2 py-2 text-center font-mono text-xs font-semibold text-muted-foreground">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="px-2 py-2">
                      <Input
                        className="h-9 min-w-0 text-sm"
                        value={item.titulo}
                        onChange={(e) => updateItem(idx, { titulo: e.target.value })}
                        placeholder="Ex.: Folha de Pagamento Analítica"
                        aria-label={`Nome do documento ${idx + 1}`}
                      />
                    </TableCell>
                    <TableCell className="px-1 py-2 text-right whitespace-nowrap sm:px-2">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hidden h-8 w-8 sm:inline-flex"
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Mover para cima"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="hidden h-8 w-8 sm:inline-flex"
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === items.length - 1}
                          aria-label="Mover para baixo"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant={suapOpen ? 'secondary' : 'ghost'}
                          size="icon"
                          className={`h-8 w-8 ${item.anexar_no_suap ? 'text-primary' : 'text-muted-foreground'}`}
                          onClick={() => setOpenSuapIndex(suapOpen ? null : idx)}
                          aria-expanded={suapOpen}
                          aria-controls={panelId}
                          aria-label={`Configurar SUAP da linha ${idx + 1}`}
                          title={item.anexar_no_suap ? 'Configurar anexação no SUAP' : 'Não anexa no SUAP (toque para configurar)'}
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => removeItem(idx)}
                          disabled={items.length <= 1}
                          aria-label="Remover linha"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {suapOpen && (
                    <TableRow className="bg-muted/40 hover:bg-muted/40" data-suap-panel>
                      <TableCell colSpan={3} className="px-3 pb-4 pt-1 sm:px-4 [&:has([role=checkbox])]:pr-3 sm:[&:has([role=checkbox])]:pr-4">
                        <div id={panelId} className="space-y-3">
                          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                            <Label htmlFor={`imr-suap-anexar-${idx}`} className="text-sm font-medium">
                              Anexar automaticamente no SUAP
                            </Label>
                            <Checkbox
                              id={`imr-suap-anexar-${idx}`}
                              checked={item.anexar_no_suap}
                              onCheckedChange={(checked) => updateItem(idx, { anexar_no_suap: Boolean(checked) })}
                              aria-label={`Anexar automaticamente no SUAP na linha ${idx + 1}`}
                            />
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground" htmlFor={`imr-suap-tipo-${idx}`}>
                                Tipo de documento (SUAP)
                              </Label>
                              <Input
                                id={`imr-suap-tipo-${idx}`}
                                className="h-9 text-sm"
                                list="imr-suap-tipos-doc"
                                value={item.suap_tipo_documento}
                                onChange={(e) => updateItem(idx, { suap_tipo_documento: e.target.value })}
                                disabled={!item.anexar_no_suap}
                                aria-label={`Tipo de documento SUAP da linha ${idx + 1}`}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Conferência (SUAP)</Label>
                              <Select
                                value={item.suap_tipo_conferencia}
                                onValueChange={(v) => updateItem(idx, { suap_tipo_conferencia: v })}
                                disabled={!item.anexar_no_suap}
                              >
                                <SelectTrigger className="h-9 text-sm" aria-label={`Conferência SUAP da linha ${idx + 1}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {IMR_SUAP_TIPO_CONFERENCIA_SUGESTOES.map((conf) => (
                                    <SelectItem key={conf} value={conf}>
                                      {conf}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <Label className="text-xs text-muted-foreground" htmlFor={`imr-suap-assunto-${idx}`}>
                                Assunto no SUAP (use {'{documento}'} e {'{competencia}'})
                              </Label>
                              <Input
                                id={`imr-suap-assunto-${idx}`}
                                className="h-9 text-sm"
                                value={item.suap_assunto_template}
                                onChange={(e) => updateItem(idx, { suap_assunto_template: e.target.value })}
                                disabled={!item.anexar_no_suap}
                                placeholder="{documento} - {competencia}"
                                aria-label={`Assunto no SUAP da linha ${idx + 1}`}
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 sm:hidden">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => moveItem(idx, -1)}
                              disabled={idx === 0}
                            >
                              <ArrowUp className="mr-1.5 h-3.5 w-3.5" />
                              Subir linha
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => moveItem(idx, 1)}
                              disabled={idx === items.length - 1}
                            >
                              <ArrowDown className="mr-1.5 h-3.5 w-3.5" />
                              Descer linha
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <datalist id="imr-suap-tipos-doc">
        {IMR_SUAP_TIPO_DOCUMENTO_SUGESTOES.map((tipo) => (
          <option key={tipo} value={tipo} />
        ))}
      </datalist>
    </div>
  );
}
