import { Copy, Printer } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { DespachoGerado } from '@/lib/bolsaDespachos';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titulo: string;
  despachos: DespachoGerado[];
};

function imprimir(despachos: DespachoGerado[]) {
  const janela = window.open('', '_blank', 'noopener=no');
  if (!janela) {
    toast.error('O navegador bloqueou a janela de impressão.');
    return;
  }
  const corpo = despachos
    .map((despacho, indice) => `<section style="${indice ? 'page-break-before:always;' : ''}">${despacho.html}</section>`)
    .join('');
  janela.document.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Despachos</title>` +
      '<style>body{font-family:Arial,sans-serif;font-size:12pt;margin:2cm}table{font-size:11pt}th{text-align:left}</style>' +
      `</head><body>${corpo}</body></html>`,
  );
  janela.document.close();
  janela.focus();
  janela.print();
}

/** Mostra um ou vários despachos gerados, para copiar no SUAP ou imprimir. */
export function BolsaDespachosDialog({ open, onOpenChange, titulo, despachos }: Props) {
  const copiar = async (despacho: DespachoGerado) => {
    try {
      const modo = await copySuapDocumentToClipboard(despacho.html, { plainText: despacho.texto });
      toast.success(modo === 'html' ? 'Despacho copiado. Cole no editor do SUAP.' : 'Despacho copiado como texto.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            {despachos.length === 1
              ? 'Confira o texto, copie e cole no documento do SUAP.'
              : `${despachos.length} despachos, um por projeto. Copie cada um ou imprima todos.`}
          </DialogDescription>
        </DialogHeader>
        {despachos.length > 1 ? (
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => imprimir(despachos)}>
              <Printer className="mr-2 h-4 w-4" /> Imprimir todos
            </Button>
          </div>
        ) : null}
        <div className="space-y-6">
          {despachos.map((despacho) => (
            <article key={despacho.titulo} className="rounded-md border p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{despacho.titulo}</h3>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void copiar(despacho)}>
                    <Copy className="mr-2 h-4 w-4" /> Copiar
                  </Button>
                  {despachos.length === 1 ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => imprimir([despacho])}>
                      <Printer className="mr-2 h-4 w-4" /> Imprimir
                    </Button>
                  ) : null}
                </div>
              </div>
              {/* O HTML vem só de bolsaDespachos.ts, que escapa todo dado digitado. */}
              <div className="prose prose-sm max-w-none text-sm" dangerouslySetInnerHTML={{ __html: despacho.html }} />
            </article>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
