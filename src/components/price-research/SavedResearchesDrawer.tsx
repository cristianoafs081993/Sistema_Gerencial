import { useMemo, useState } from 'react';
import { Calendar, FolderOpen, Loader2, Plus, Search, Trash2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { PriceResearchRecord } from '@/services/priceResearch';
import { formatShortDate } from './priceResearchWorkbench';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  researches: PriceResearchRecord[];
  isLoading: boolean;
  loadingId?: string;
  deletingId?: string | null;
  currentResearchId?: string;
  onStartNew: () => void;
  onOpenResearch: (id: string) => void;
  onDeleteResearch: (id: string) => void;
};

const STATUS_LABELS: Record<PriceResearchRecord['status'], { label: string; className: string }> = {
  draft: { label: 'Rascunho', className: 'border-border bg-muted text-muted-foreground' },
  review: { label: 'Em revisão', className: 'border-warning/35 bg-warning/10 text-warning' },
  completed: { label: 'Concluída', className: 'border-success/35 bg-success/10 text-success' },
};

export function SavedResearchesDrawer({
  open,
  onOpenChange,
  researches,
  isLoading,
  loadingId,
  deletingId,
  currentResearchId,
  onStartNew,
  onOpenResearch,
  onDeleteResearch,
}: Props) {
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return researches;
    return researches.filter((r) =>
      [r.title, r.objectDescription, r.processNumber, r.responsibleName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [researches, filter]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle className="flex items-center gap-2 text-base">
            <FolderOpen className="h-4 w-4 text-primary" />
            Minhas Pesquisas Salvas
          </SheetTitle>
          <SheetDescription className="text-xs">
            Retome pesquisas em andamento ou inicie uma nova bancada limpa.
          </SheetDescription>
        </SheetHeader>

        <div className="border-b border-border px-6 py-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar por objeto ou processo..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 shrink-0 gap-1 text-xs"
            onClick={() => {
              onStartNew();
              onOpenChange(false);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Nova
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border/70">
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando pesquisas...
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <FolderOpen className="mx-auto h-7 w-7 text-muted-foreground/50" />
              <p className="text-xs font-semibold text-foreground">Nenhuma pesquisa encontrada</p>
              <p className="text-[11px] text-muted-foreground">
                Salve sua pesquisa atual pelo botão "Salvar" ou "Gerar Relatório" para vê-la aqui.
              </p>
            </div>
          ) : (
            filtered.map((record) => {
              const statusMeta = STATUS_LABELS[record.status] ?? STATUS_LABELS.review;
              const isCurrent = currentResearchId === record.id;
              const isOpening = loadingId === record.id;
              const isDeleting = deletingId === record.id;

              return (
                <div
                  key={record.id}
                  className={`px-6 py-3.5 flex items-start justify-between gap-3 transition-colors hover:bg-muted/30 ${
                    isCurrent ? 'bg-accent/40' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenResearch(record.id)}
                    disabled={isOpening}
                    className="min-w-0 flex-1 text-left space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={`px-1.5 py-0 text-[10px] ${statusMeta.className}`}>
                        {statusMeta.label}
                      </Badge>
                      {record.processNumber && (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {record.processNumber}
                        </span>
                      )}
                      {isCurrent && (
                        <Badge variant="outline" className="border-primary/30 bg-primary/10 px-1.5 py-0 text-[10px] text-primary">
                          Aberta
                        </Badge>
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs font-bold text-foreground">
                      {record.objectDescription || record.title || 'Pesquisa sem título'}
                    </p>
                    <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {formatShortDate(record.researchDate)}
                      </span>
                      {record.responsibleName && <span>· {record.responsibleName}</span>}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {isOpening && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                    <button
                      type="button"
                      onClick={() => onDeleteResearch(record.id)}
                      disabled={isDeleting}
                      className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      title="Excluir pesquisa"
                      aria-label={`Excluir pesquisa ${record.title}`}
                    >
                      {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
