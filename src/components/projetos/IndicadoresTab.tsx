import { useState } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { parseValorBR, type ProjetoIndicador } from '@/lib/projetos';
import { atualizarIndicador } from '@/services/projetos';

import { EmptyNote, ProgressRow, useInvalidatePrograma } from './shared';

const fmt = (value: number | null) => (value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }));

function IndicadorDialog({ indicador, onClose, programaCodigo }: { indicador: ProjetoIndicador; onClose: () => void; programaCodigo: string }) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [atual, setAtual] = useState(indicador.valor_atual === null ? '' : String(indicador.valor_atual).replace('.', ','));
  const [meta, setMeta] = useState(indicador.valor_meta === null ? '' : String(indicador.valor_meta).replace('.', ','));
  const [obs, setObs] = useState(indicador.observacao ?? '');
  const [saving, setSaving] = useState(false);

  const atualNum = atual.trim() === '' ? null : parseValorBR(atual);
  const metaNum = meta.trim() === '' ? null : parseValorBR(meta);
  const invalido = (atualNum !== null && !Number.isFinite(atualNum)) || (metaNum !== null && !Number.isFinite(metaNum));

  const salvar = async () => {
    setSaving(true);
    try {
      await atualizarIndicador(indicador.id, { valor_atual: atualNum, valor_meta: metaNum, observacao: obs.trim() || null });
      await invalidate();
      toast.success('Indicador atualizado.');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>
            {indicador.codigo} · {indicador.nome}
          </DialogTitle>
          <DialogDescription>
            {indicador.unidade}
            {indicador.forma_afericao ? ` · aferição: ${indicador.forma_afericao}` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ind-atual">Valor atual</Label>
              <Input id="ind-atual" inputMode="decimal" value={atual} onChange={(event) => setAtual(event.target.value)} className="text-base sm:text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ind-meta">Meta</Label>
              <Input id="ind-meta" inputMode="decimal" value={meta} onChange={(event) => setMeta(event.target.value)} className="text-base sm:text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ind-obs">Observação</Label>
            <Textarea id="ind-obs" rows={2} value={obs} onChange={(event) => setObs(event.target.value)} maxLength={1000} className="text-base sm:text-sm" />
          </div>
          {invalido ? <p className="text-xs text-destructive">Use só números (ex.: 12 ou 12,5).</p> : null}
        </div>
        <DialogFooter className="mt-2 flex-row gap-2 sm:justify-end">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="h-10 flex-1 sm:flex-none" disabled={saving || invalido} onClick={() => void salvar()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function IndicadoresTab({ indicadores, programaCodigo }: { indicadores: ProjetoIndicador[]; programaCodigo: string }) {
  const [editando, setEditando] = useState<ProjetoIndicador | null>(null);
  if (indicadores.length === 0) return <EmptyNote>Nenhum indicador cadastrado.</EmptyNote>;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {indicadores.map((indicador) => {
        const pct = indicador.valor_meta && indicador.valor_atual !== null ? (indicador.valor_atual / indicador.valor_meta) * 100 : 0;
        return (
          <button
            key={indicador.id}
            type="button"
            onClick={() => setEditando(indicador)}
            className="space-y-2 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 sm:p-4"
          >
            <div className="flex items-start gap-2">
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold">{indicador.codigo}</span>
              <span className="min-w-0 flex-1 text-sm font-medium leading-snug">{indicador.nome}</span>
              <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </div>
            <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {indicador.unidade}
                {indicador.metas.length ? ` · ${indicador.metas.join(', ')}` : ''}
              </span>
              <span className="font-mono tabular-nums text-foreground">
                <span className="font-semibold">{fmt(indicador.valor_atual)}</span> / {fmt(indicador.valor_meta)}
              </span>
            </div>
            {indicador.valor_meta ? <ProgressRow label="da meta" value={pct} tone={pct >= 100 ? 'success' : 'primary'} /> : null}
          </button>
        );
      })}
      {editando ? <IndicadorDialog indicador={editando} programaCodigo={programaCodigo} onClose={() => setEditando(null)} /> : null}
    </div>
  );
}
