import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Download, ExternalLink, FileSignature, Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import RichTextEditor from '@/components/Editor/RichTextEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCnpjCpf, type MinutaAtaItemFonte } from '@/lib/ataRegistroPrecosMinuta';
import { MINUTA_CONTRATO_PADRAO_ID, minutaContratoDocHtml, nomeArquivoMinutaContrato } from '@/lib/minutaContrato';
import { copySuapDocumentToClipboard } from '@/lib/suapClipboard';
import { buildSuapContratoCloneUrl } from '@/lib/suapCloneAutomation';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';
import { baixarArquivo } from '@/services/minutasAtaRegistroPrecos';
import {
  dadosMinutaContrato,
  fornecedoresDoPregao,
  gerarMinutaContratoHtml,
  listarModelosMinutaContrato,
  podeGerarMinutaContrato,
} from '@/services/minutasContrato';

type Props = { pregao: LicitacaoPncpRow; itens: MinutaAtaItemFonte[] };

type EditorState = { html: string; titulo: string; nomeArquivo: string; assunto: string; suapModeloId: string };

/** Último documento modelo do SUAP usado neste navegador, para modelos sem ID gravado. */
const ULTIMO_MODELO_SUAP_KEY = 'siages-minuta-contrato-suap-modelo';

function lerUltimoModeloSuap() {
  try {
    return localStorage.getItem(ULTIMO_MODELO_SUAP_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Minuta de contrato a partir de um modelo de texto (padrão do SIAGES ou criado pelo servidor nas
 * configurações da extensão), com o texto editável antes de copiar para o SUAP ou baixar em Word.
 */
export function MinutaContratoSection({ pregao, itens }: Props) {
  const fornecedores = useMemo(() => fornecedoresDoPregao(pregao, itens), [pregao, itens]);
  const [fornecedorNi, setFornecedorNi] = useState<string>('');
  const [modeloId, setModeloId] = useState<string>('');
  const [editor, setEditor] = useState<EditorState | null>(null);

  const modelos = useQuery({
    queryKey: ['minuta-contrato-modelos'],
    queryFn: listarModelosMinutaContrato,
    staleTime: 30_000,
  });

  const fornecedor = fornecedores.find((f) => f.ni === fornecedorNi) ?? fornecedores[0];
  const listaModelos = modelos.data ?? [];
  const modelo = listaModelos.find((m) => m.id === modeloId) ?? listaModelos[0];

  const gerar = useMutation({
    mutationFn: async () => {
      if (!fornecedor || !modelo) throw new Error('Escolha o fornecedor e o modelo.');
      return gerarMinutaContratoHtml(pregao, fornecedor, modelo);
    },
    onSuccess: (resultado) => {
      if (!resultado.comCadastro) toast.warning('Não foi possível consultar a Receita; endereço, contatos e representante ficaram para preencher.');
      const dados = dadosMinutaContrato(pregao, resultado.dados.fornecedor);
      const numeroPregao = `${String(dados.pregao.numeroCompra).replace(/\D/g, '').padStart(5, '0')}/${dados.pregao.anoCompra}`;
      setEditor((atual) => ({
        html: resultado.html,
        titulo: `Minuta de contrato — ${resultado.dados.fornecedor.nome}`,
        nomeArquivo: nomeArquivoMinutaContrato(dados),
        assunto: `Minuta de Contrato - Pregão ${numeroPregao} - ${resultado.dados.fornecedor.nome}`.slice(0, 200),
        suapModeloId: atual?.suapModeloId || modelo?.suapModeloId || lerUltimoModeloSuap(),
      }));
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar a minuta.'),
  });

  if (!podeGerarMinutaContrato(itens) || !fornecedores.length) return null;

  const copiar = async () => {
    if (!editor) return;
    try {
      const formato = await copySuapDocumentToClipboard(editor.html);
      if (formato === 'html') toast.success('Minuta copiada. Cole no editor do documento no SUAP.');
      else toast.warning('O navegador copiou só o texto, sem formatação. Se preferir, baixe o .doc.');
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto no editor e copie manualmente.');
    }
  };

  const criarNoSuap = () => {
    if (!editor) return;
    try {
      const url = buildSuapContratoCloneUrl({ templateId: editor.suapModeloId, subject: editor.assunto, html: editor.html });
      try { localStorage.setItem(ULTIMO_MODELO_SUAP_KEY, editor.suapModeloId.trim()); } catch { /* armazenamento indisponível */ }
      window.open(url, '_blank', 'noopener');
      toast.success('Abrindo o SUAP: a extensão preenche o assunto e cola a minuta no editor para você revisar e salvar.');
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : 'Não foi possível abrir o SUAP.');
    }
  };

  const baixar = () => {
    if (!editor) return;
    const blob = new Blob(['﻿', minutaContratoDocHtml(editor.titulo, editor.html)], { type: 'application/msword' });
    baixarArquivo(blob, editor.nomeArquivo);
  };

  return (
    <section className="space-y-3 rounded-lg border border-border p-3">
      <div>
        <h3 className="text-sm font-semibold text-text-primary">Minuta de contrato</h3>
        <p className="text-xs text-muted-foreground">
          Gera o texto a partir de um modelo com variáveis do pregão e do fornecedor. Seus modelos ficam nas configurações da extensão, em Modelos de documentos. O texto pode ser editado antes de copiar para o SUAP ou baixar.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="minuta-contrato-fornecedor" className="text-xs">Fornecedor</Label>
          <Select value={fornecedor?.ni ?? ''} onValueChange={setFornecedorNi}>
            <SelectTrigger id="minuta-contrato-fornecedor" aria-label="Fornecedor da minuta de contrato"><SelectValue /></SelectTrigger>
            <SelectContent>
              {fornecedores.map((f) => (
                <SelectItem key={f.ni} value={f.ni}>{f.nome} · {formatCnpjCpf(f.ni)} · {f.itens.length} item(ns)</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="minuta-contrato-modelo" className="text-xs">Modelo</Label>
          <Select value={modelo?.id ?? MINUTA_CONTRATO_PADRAO_ID} onValueChange={setModeloId} disabled={modelos.isLoading}>
            <SelectTrigger id="minuta-contrato-modelo" aria-label="Modelo da minuta de contrato"><SelectValue placeholder="Carregando modelos..." /></SelectTrigger>
            <SelectContent>
              {listaModelos.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex justify-end">
        <Button size="sm" className="gap-2" onClick={() => gerar.mutate()} disabled={gerar.isPending || !modelo}>
          {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
          Gerar minuta de contrato
        </Button>
      </div>

      <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) setEditor(null); }}>
        <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-3">
          <DialogHeader>
            <DialogTitle>{editor?.titulo}</DialogTitle>
            <DialogDescription>
              Confira e edite o texto. Os trechos entre colchetes, em amarelo, ficaram para preencher.
            </DialogDescription>
          </DialogHeader>
          {editor ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <div className="space-y-1">
                <Label htmlFor="minuta-contrato-assunto" className="text-xs">Assunto no SUAP</Label>
                <Input id="minuta-contrato-assunto" value={editor.assunto} maxLength={200} onChange={(e) => setEditor((atual) => (atual ? { ...atual, assunto: e.target.value } : atual))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="minuta-contrato-suap-id" className="text-xs">Documento modelo no SUAP (ID)</Label>
                <Input id="minuta-contrato-suap-id" inputMode="numeric" placeholder="Ex.: 1026154" value={editor.suapModeloId} onChange={(e) => setEditor((atual) => (atual ? { ...atual, suapModeloId: e.target.value.replace(/\D/g, '') } : atual))} />
              </div>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {editor ? (
              <RichTextEditor
                content={editor.html}
                onChange={(html) => setEditor((atual) => (atual ? { ...atual, html } : atual))}
                highlightBracketPlaceholders
                toolbarRight={(
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => gerar.mutate()} disabled={gerar.isPending} title="Descarta as edições e gera de novo a partir do modelo">
                      <RotateCcw className="h-4 w-4" />Regerar
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="gap-1" onClick={baixar}>
                      <Download className="h-4 w-4" />Baixar .doc
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => void copiar()}>
                      <Copy className="h-4 w-4" />Copiar
                    </Button>
                    <Button type="button" size="sm" className="gap-1" onClick={criarNoSuap} disabled={!editor?.suapModeloId.trim() || !editor?.assunto.trim()} title={editor?.suapModeloId ? 'Clona o documento modelo no SUAP com esta minuta' : 'Informe o ID do documento modelo no SUAP'}>
                      <ExternalLink className="h-4 w-4" />Criar no SUAP
                    </Button>
                  </div>
                )}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
