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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCompetenciaLabel, type ImrContrato } from '@/lib/imrDocumentacao';

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: String(idx + 1),
  label: formatCompetenciaLabel(2026, idx + 1).monthName,
}));

type ImrAbrirMesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ano: number;
  mes: number;
  yearOptions: number[];
  onAnoChange: (ano: number) => void;
  onMesChange: (mes: number) => void;
  loading?: boolean;
  /** Contratos ativos que ainda não têm medição aberta no mês selecionado. */
  contratos: ImrContrato[];
  submitting: boolean;
  onConfirm: (contratoIds: string[]) => void;
};

/** Seleção do mês/ano e dos contratos que terão a medição aberta (todos marcados por padrão). */
export function ImrAbrirMesDialog({
  open,
  onOpenChange,
  ano,
  mes,
  yearOptions,
  onAnoChange,
  onMesChange,
  loading = false,
  contratos,
  submitting,
  onConfirm,
}: ImrAbrirMesDialogProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const mesLabel = formatCompetenciaLabel(ano, mes).short;

  useEffect(() => {
    if (open && !loading) {
      setSelected(new Set(contratos.map((c) => c.id)));
    }
  }, [open, loading, contratos, ano, mes]);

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
          <DialogDescription>Escolha o mês e marque os contratos que terão a medição aberta.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Select value={String(mes)} onValueChange={(v) => onMesChange(Number(v))} disabled={submitting}>
            <SelectTrigger className="flex-1" aria-label="Mês de competência">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTH_OPTIONS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={String(ano)} onValueChange={(v) => onAnoChange(Number(v))} disabled={submitting}>
            <SelectTrigger className="w-[104px]" aria-label="Ano de competência">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verificando contratos disponíveis…
          </div>
        ) : contratos.length === 0 ? (
          <p className="rounded-lg border border-border bg-muted/40 px-3 py-4 text-center text-sm text-muted-foreground">
            Todos os contratos ativos já têm medição aberta em {mesLabel}. Escolha outro mês acima.
          </p>
        ) : (
          <>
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

            <ul className="max-h-[45vh] space-y-1 overflow-y-auto">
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
          </>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(contratos.filter((c) => selected.has(c.id)).map((c) => c.id))}
            disabled={submitting || loading || selected.size === 0}
          >
            {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CalendarPlus className="mr-1.5 h-4 w-4" />}
            Abrir {selected.size} {selected.size === 1 ? 'contrato' : 'contratos'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
