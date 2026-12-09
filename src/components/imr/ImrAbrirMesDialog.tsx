import { useEffect, useState } from 'react';
import { CalendarPlus, Loader2 } from 'lucide-react';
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
import type { ImrContrato } from '@/lib/imrDocumentacao';

type ImrAbrirMesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Contratos ativos que ainda não têm medição aberta no mês. */
  contratos: ImrContrato[];
  /** Rótulo do mês, ex.: "01/2027". */
  mesLabel: string;
  submitting: boolean;
  onConfirm: (contratoIds: string[]) => void;
};

/** Escolha dos contratos que terão a medição do mês aberta (todos marcados por padrão). */
export function ImrAbrirMesDialog({
  open,
  onOpenChange,
  contratos,
  mesLabel,
  submitting,
  onConfirm,
}: ImrAbrirMesDialogProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) setSelected(new Set(contratos.map((c) => c.id)));
  }, [open, contratos]);

  const allSelected = contratos.length > 0 && selected.size === contratos.length;

  const toggle = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !submitting && onOpenChange(value)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-hidden">
        <DialogHeader>
          <DialogTitle>Abrir medição {mesLabel}</DialogTitle>
          <DialogDescription>Marque os contratos que terão a medição aberta neste mês.</DialogDescription>
        </DialogHeader>

        <label className="flex items-center gap-3 border-b border-border pb-3 text-sm font-semibold">
          <Checkbox
            checked={allSelected ? true : selected.size > 0 ? 'indeterminate' : false}
            onCheckedChange={(checked) =>
              setSelected(checked === true ? new Set(contratos.map((c) => c.id)) : new Set())
            }
            aria-label="Selecionar todos"
          />
          Selecionar todos ({selected.size}/{contratos.length})
        </label>

        <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
          {contratos.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-2 hover:bg-accent/50">
                <Checkbox
                  className="mt-0.5"
                  checked={selected.has(c.id)}
                  onCheckedChange={(checked) => toggle(c.id, checked === true)}
                  aria-label={`Contrato ${c.contrato_numero}`}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">Contrato {c.contrato_numero}</span>
                  <span className="block text-xs text-muted-foreground">{c.fornecedor_nome}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(contratos.filter((c) => selected.has(c.id)).map((c) => c.id))}
            disabled={submitting || selected.size === 0}
          >
            {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarPlus className="mr-1.5 h-4 w-4" />}
            Abrir {selected.size} {selected.size === 1 ? 'contrato' : 'contratos'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
