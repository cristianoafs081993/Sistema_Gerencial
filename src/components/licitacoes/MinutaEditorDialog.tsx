import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy, Download, ExternalLink, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DOCX_MIME, minutaContratoDocx } from '@/lib/minutaContratoDocx';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import { buildSuapContratoCloneUrl } from '@/lib/suapCloneAutomation';
import { baixarArquivo } from '@/services/minutasAtaRegistroPrecos';

export type MinutaEditavel = {
  /** Identifica a minuta na lista (CNPJ/CPF do fornecedor). */
  chave: string;
  rotulo: string;
  titulo: string;
  html: string;
  nomeArquivo: string;
  assunto: string;
  aviso?: string;
  /** Arquivo do modelo já preenchido: baixado como está enquanto o texto não for editado. */
  original?: { html: string; bytes: Uint8Array };
};

type Props = {
  minutas: MinutaEditavel[];
  onChange: (minutas: MinutaEditavel[]) => void;
  onRegerar: (minuta: MinutaEditavel) => Promise<MinutaEditavel>;
  /** ID do documento modelo no SUAP gravado no modelo escolhido. */
  modeloSuapPadrao?: string | null;
  /** Onde fica, neste navegador, o último ID de documento modelo usado para este tipo de minuta. */
  chaveModeloSuap: string;
};

function lerUltimoModelo(chave: string) {
  try {
    return localStorage.getItem(chave) ?? '';
  } catch {
    return '';
  }
}

/** Baixa o arquivo do modelo quando nada foi editado; senão, monta o .docx com o texto do editor. */
export function docxDaMinuta(minuta: MinutaEditavel) {
  return minuta.original && minuta.original.html === minuta.html ? minuta.original.bytes : minutaContratoDocx(minuta.titulo, minuta.html);
}

/** Editor das minutas de ata e de contrato: conferir, baixar em Word, copiar ou criar o documento no SUAP. */
export function MinutaEditorDialog({ minutas, onChange, onRegerar, modeloSuapPadrao, chaveModeloSuap }: Props) {
  const [chaveAtual, setChaveAtual] = useState<string | null>(null);
  const [modeloDigitado, setModeloDigitado] = useState<string | null>(null);
  const editor = minutas.find((m) => m.chave === chaveAtual) ?? minutas[0] ?? null;
  const suapModeloId = modeloDigitado ?? (modeloSuapPadrao || lerUltimoModelo(chaveModeloSuap));

  const trocar = (nova: MinutaEditavel) => onChange(minutas.map((m) => (m.chave === nova.chave ? nova : m)));
  const regerar = useMutation({
    mutationFn: onRegerar,
    onSuccess: trocar,
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar a minuta.'),
  });

  const copiar = async () => {
    if (!editor) return;
    try {
      const formato = await copySuapDocumentToClipboard(editor.html);
      if (formato === 'html') toast.success('Minuta copiada. Cole no editor do documento no SUAP.');
      else toast.warning('O navegador copiou só o texto, sem formatação. Se preferir, baixe o .docx.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto no editor e copie manualmente.');
    }
  };

  const criarNoSuap = () => {
    if (!editor) return;
    try {
      const url = buildSuapContratoCloneUrl({ templateId: suapModeloId, subject: editor.assunto, html: editor.html });
      try { localStorage.setItem(chaveModeloSuap, suapModeloId.trim()); } catch { /* armazenamento indisponível */ }
      window.open(url, '_blank', 'noopener');
      toast.success('Abrindo o SUAP: a extensão preenche o assunto e cola a minuta no editor para você revisar e salvar.');
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : 'Não foi possível abrir o SUAP.');
    }
  };

  const baixar = (minuta: MinutaEditavel) => baixarArquivo(new Blob([docxDaMinuta(minuta)], { type: DOCX_MIME }), minuta.nomeArquivo);

  return (
    <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) onChange([]); }}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-3">
        <DialogHeader>
          <DialogTitle>{editor?.titulo}</DialogTitle>
          <DialogDescription>
            Confira e edite o texto. Os trechos destacados, entre colchetes, ficaram para preencher.
            {editor?.aviso ? ` ${editor.aviso}` : null}
          </DialogDescription>
        </DialogHeader>
        {minutas.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Minutas geradas">
            {minutas.map((m) => (
              <Button key={m.chave} type="button" role="tab" aria-selected={m === editor} size="sm" variant={m === editor ? 'default' : 'outline'} className="max-w-[16rem] truncate" onClick={() => setChaveAtual(m.chave)} title={m.rotulo}>
                {m.rotulo}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" className="ml-auto gap-1" onClick={() => minutas.forEach(baixar)}>
              <Download className="h-4 w-4" />Baixar todas
            </Button>
          </div>
        ) : null}
        {editor ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
            <div className="space-y-1">
              <Label htmlFor="minuta-assunto" className="text-xs">Assunto no SUAP</Label>
              <Input id="minuta-assunto" value={editor.assunto} maxLength={200} onChange={(e) => trocar({ ...editor, assunto: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="minuta-suap-id" className="text-xs">Documento modelo no SUAP (ID)</Label>
              <Input id="minuta-suap-id" inputMode="numeric" placeholder="Ex.: 1026154" value={suapModeloId} onChange={(e) => setModeloDigitado(e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {editor ? (
            <RichTextEditor
              key={editor.chave}
              content={editor.html}
              onChange={(html) => trocar({ ...editor, html })}
              highlightBracketPlaceholders
              highlightPendingFields
              permiteTabelas
              toolbarRight={(
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => regerar.mutate(editor)} disabled={regerar.isPending} title="Descarta as edições desta minuta e gera de novo a partir do modelo">
                    <RotateCcw className="h-4 w-4" />Regerar
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => baixar(editor)}>
                    <Download className="h-4 w-4" />Baixar .docx
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => void copiar()}>
                    <Copy className="h-4 w-4" />Copiar
                  </Button>
                  <Button type="button" size="sm" className="gap-1" onClick={criarNoSuap} disabled={!suapModeloId.trim() || !editor.assunto.trim()} title={suapModeloId ? 'Clona o documento modelo no SUAP com esta minuta' : 'Informe o ID do documento modelo no SUAP'}>
                    <ExternalLink className="h-4 w-4" />Criar no SUAP
                  </Button>
                </div>
              )}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
