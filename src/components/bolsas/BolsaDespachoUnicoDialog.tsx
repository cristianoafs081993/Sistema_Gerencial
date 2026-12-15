import { useEffect, useMemo, useState } from 'react';
import { FileText } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { EntradaDeDespachoDoLote } from '@/lib/bolsaDespachos';
import { BOLSA_COORDENACAO_LABEL, arredondarCentavos, formatarMoeda } from '@/lib/bolsas';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entradas: EntradaDeDespachoDoLote[];
  onGerar: (selecionadas: EntradaDeDespachoDoLote[]) => void;
};

const totalDe = (entrada: EntradaDeDespachoDoLote) =>
  arredondarCentavos(entrada.bolsistas.reduce((soma, bolsista) => soma + Number(bolsista.valor), 0));

/**
 * Escolhe quais projetos do lote entram no despacho único à Direção.
 * Projetos de outra coordenação, ou que não devem ir agora, ficam de fora e podem sair em outro despacho.
 */
export function BolsaDespachoUnicoDialog({ open, onOpenChange, entradas, onGerar }: Props) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) setMarcados(new Set(entradas.map((entrada) => entrada.projetoId)));
  }, [open, entradas]);

  const selecionadas = useMemo(() => entradas.filter((entrada) => marcados.has(entrada.projetoId)), [entradas, marcados]);
  const total = arredondarCentavos(selecionadas.reduce((soma, entrada) => soma + totalDe(entrada), 0));
  const todos = entradas.length > 0 && selecionadas.length === entradas.length;

  const alternar = (id: string, marcado: boolean) =>
    setMarcados((atual) => {
      const proximo = new Set(atual);
      if (marcado) proximo.add(id);
      else proximo.delete(id);
      return proximo;
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Despacho único à Direção</DialogTitle>
          <DialogDescription>Escolha os projetos que vão neste despacho. Os que ficarem de fora podem ir em outro despacho depois.</DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox
            checked={todos ? true : selecionadas.length ? 'indeterminate' : false}
            onCheckedChange={(valor) => setMarcados(valor === true ? new Set(entradas.map((entrada) => entrada.projetoId)) : new Set())}
            aria-label="Marcar todos os projetos"
          />
          Todos os projetos ({entradas.length})
        </label>
        <ul className="divide-y rounded-md border">
          {entradas.map((entrada) => (
            <li key={entrada.projetoId}>
              <label className="flex cursor-pointer items-start gap-3 p-3 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={marcados.has(entrada.projetoId)}
                  onCheckedChange={(valor) => alternar(entrada.projetoId, valor === true)}
                  aria-label={entrada.projeto.titulo}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{entrada.projeto.titulo}</span>
                  <span className="block text-muted-foreground">
                    {BOLSA_COORDENACAO_LABEL[entrada.projeto.tipo]} · {entrada.projeto.orientador_nome || 'sem orientador'} · {entrada.bolsistas.length} bolsista(s)
                  </span>
                </span>
                <span className="whitespace-nowrap tabular-nums">{formatarMoeda(totalDe(entrada))}</span>
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="text-sm text-muted-foreground">
            {selecionadas.length} projeto(s) · {formatarMoeda(total)}
          </span>
          <Button type="button" disabled={!selecionadas.length} onClick={() => onGerar(selecionadas)}>
            <FileText className="mr-2 h-4 w-4" /> Gerar despacho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
