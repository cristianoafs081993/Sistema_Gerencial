import { useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, Loader2, Paperclip } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { diasParaFim, formatBRL, formatDateBR, formatMesAno, percentualEntregas, situacaoMeta, toIsoDate, type ProjetoEntrega, type ProjetoMeta } from '@/lib/projetos';
import { atualizarEntrega } from '@/services/projetos';

import { ProgressRow, SituacaoBadge, corSuave, useInvalidatePrograma } from './shared';

type Props = {
  metas: ProjetoMeta[];
  entregas: ProjetoEntrega[];
  programaCodigo: string;
  cor?: string;
};

function EntregaDialog({ entrega, onClose, programaCodigo }: { entrega: ProjetoEntrega; onClose: () => void; programaCodigo: string }) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [concluida, setConcluida] = useState(entrega.concluida);
  const [data, setData] = useState(entrega.concluida_em ?? toIsoDate(new Date()));
  const [responsavel, setResponsavel] = useState(entrega.responsavel ?? '');
  const [url, setUrl] = useState(entrega.evidencia_url ?? '');
  const [descricao, setDescricao] = useState(entrega.evidencia_descricao ?? '');
  const [saving, setSaving] = useState(false);

  const urlInvalida = url.trim() !== '' && !/^https?:\/\//i.test(url.trim());

  const salvar = async () => {
    setSaving(true);
    try {
      await atualizarEntrega(entrega.id, {
        concluida,
        concluida_em: concluida ? data || null : null,
        responsavel: responsavel.trim() || null,
        evidencia_url: url.trim() || null,
        evidencia_descricao: descricao.trim() || null,
      });
      await invalidate();
      toast.success('Entrega salva.');
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>Entrega {entrega.letra})</DialogTitle>
          <DialogDescription>{entrega.descricao}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="flex items-center gap-3 rounded-lg border border-border p-3">
            <Checkbox checked={concluida} onCheckedChange={(value) => setConcluida(value === true)} />
            <span className="text-sm font-medium">Entrega concluída</span>
          </label>
          {concluida ? (
            <div className="space-y-1.5">
              <Label htmlFor="entrega-data">Concluída em</Label>
              <Input id="entrega-data" type="date" value={data} onChange={(event) => setData(event.target.value)} className="text-base sm:text-sm" />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="entrega-resp">Responsável</Label>
            <Input
              id="entrega-resp"
              value={responsavel}
              onChange={(event) => setResponsavel(event.target.value)}
              maxLength={200}
              placeholder="Quem cuida desta entrega"
              className="text-base sm:text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="entrega-url">Link da evidência</Label>
            <Input
              id="entrega-url"
              inputMode="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://suap.ifrn.edu.br/documento/..."
              className="text-base sm:text-sm"
              aria-invalid={urlInvalida}
            />
            {urlInvalida ? (
              <p className="text-xs text-destructive">O link precisa começar com http:// ou https://</p>
            ) : (
              <p className="text-xs text-muted-foreground">Documento do SUAP, relatório, ata, lista de presença ou foto.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="entrega-desc">Observação</Label>
            <Textarea id="entrega-desc" rows={2} value={descricao} onChange={(event) => setDescricao(event.target.value)} maxLength={1000} className="text-base sm:text-sm" />
          </div>
        </div>
        <DialogFooter className="mt-2 flex-row gap-2 sm:justify-end">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="h-10 flex-1 sm:flex-none" disabled={saving || urlInvalida} onClick={() => void salvar()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MetasTab({ metas, entregas, programaCodigo, cor = '#1E88E5' }: Props) {
  const invalidate = useInvalidatePrograma(programaCodigo);
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [editando, setEditando] = useState<ProjetoEntrega | null>(null);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  const porMeta = useMemo(() => {
    const map = new Map<string, ProjetoEntrega[]>();
    entregas.forEach((entrega) => {
      const lista = map.get(entrega.meta_id) ?? [];
      lista.push(entrega);
      map.set(entrega.meta_id, lista);
    });
    return map;
  }, [entregas]);

  const alternar = async (entrega: ProjetoEntrega, concluida: boolean) => {
    setSalvandoId(entrega.id);
    try {
      await atualizarEntrega(entrega.id, {
        concluida,
        concluida_em: concluida ? (entrega.concluida_em ?? toIsoDate(new Date())) : null,
      });
      await invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.');
    } finally {
      setSalvandoId(null);
    }
  };

  return (
    <div className="space-y-3">
      {metas.map((meta) => {
        const lista = porMeta.get(meta.id) ?? [];
        const situacao = situacaoMeta(meta, lista);
        const pct = percentualEntregas(lista);
        const aberta = abertas[meta.id] ?? false;
        const dias = diasParaFim(meta.fim_previsto);
        const venceLogo = situacao !== 'concluida' && situacao !== 'atrasada' && dias >= 0 && dias <= 30;
        return (
          <section key={meta.id} className="rounded-xl border border-border border-l-4 bg-card" style={{ borderLeftColor: cor }}>
            <button type="button" className="flex w-full items-start gap-3 p-3 text-left sm:p-4" aria-expanded={aberta} onClick={() => setAbertas((prev) => ({ ...prev, [meta.id]: !aberta }))}>
              <span className="mt-0.5 shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-semibold" style={{ backgroundColor: corSuave(cor), color: cor }}>
                {meta.codigo}
              </span>
              <span className="min-w-0 flex-1 space-y-2">
                <span className="block text-sm font-semibold leading-snug text-foreground">{meta.titulo}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <SituacaoBadge value={situacao} />
                  <span>
                    {formatMesAno(meta.inicio_previsto)} a {formatMesAno(meta.fim_previsto)}
                  </span>
                  <span className="font-mono tabular-nums">{formatBRL(meta.valor_previsto)}</span>
                  {venceLogo ? (
                    <span className="font-medium text-warning">
                      vence em {dias} dia{dias === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </span>
                <ProgressRow
                  label={`${lista.filter((entrega) => entrega.concluida).length} de ${lista.length} entregas`}
                  value={pct}
                  tone={situacao === 'atrasada' ? 'danger' : 'success'}
                  color={situacao === 'atrasada' || situacao === 'concluida' ? undefined : cor}
                />
              </span>
              <ChevronDown className={cn('mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberta && 'rotate-180')} aria-hidden />
            </button>
            {aberta ? (
              <div className="space-y-3 border-t border-border px-3 pb-3 pt-3 sm:px-4">
                {meta.produto ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">Produto: </span>
                    {meta.produto}
                  </p>
                ) : null}
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {lista.map((entrega) => (
                    <li key={entrega.id} className="flex items-start gap-3 p-3">
                      <Checkbox
                        className="mt-0.5 h-5 w-5"
                        checked={entrega.concluida}
                        disabled={salvandoId === entrega.id}
                        onCheckedChange={(value) => void alternar(entrega, value === true)}
                        aria-label={`Marcar entrega ${entrega.letra} como concluída`}
                      />
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditando(entrega)}>
                        <span className={cn('block text-sm', entrega.concluida && 'text-muted-foreground line-through decoration-muted-foreground/50')}>
                          <span className="font-mono text-xs text-muted-foreground">{entrega.letra}) </span>
                          {entrega.descricao}
                        </span>
                        {entrega.concluida || entrega.responsavel || entrega.evidencia_url ? (
                          <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                            {entrega.concluida_em ? <span>{formatDateBR(entrega.concluida_em)}</span> : null}
                            {entrega.responsavel ? <span>{entrega.responsavel}</span> : null}
                            {entrega.evidencia_url ? (
                              <span className="inline-flex items-center gap-1 text-primary">
                                <Paperclip className="h-3 w-3" aria-hidden />
                                evidência
                              </span>
                            ) : entrega.concluida ? (
                              <span className="text-warning">sem evidência</span>
                            ) : null}
                          </span>
                        ) : null}
                      </button>
                      {entrega.evidencia_url ? (
                        <a href={entrega.evidencia_url} target="_blank" rel="noreferrer" className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-primary" aria-label="Abrir evidência">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">Toque no texto da entrega para registrar data, responsável e o link da evidência.</p>
              </div>
            ) : null}
          </section>
        );
      })}
      {editando ? <EntregaDialog entrega={editando} programaCodigo={programaCodigo} onClose={() => setEditando(null)} /> : null}
    </div>
  );
}
