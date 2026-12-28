import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, ExternalLink, FileCheck2, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import { MinutaEditorDialog, type MinutaEditavel } from '@/components/licitacoes/MinutaEditorDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { docxParaHtml } from '@/lib/docxParaHtml';
import {
  avaliarItens,
  filtrarItensParaIa,
  identificarContexto,
  lerItensDoModelo,
  localizacao,
  MODELOS_LISTA,
  preencherListaDocx,
  type ContextoIdentificado,
  type ContextoLista,
  type DocumentoLido,
  type ItemLista,
  type RespostaIa,
  type SituacaoItem,
} from '@/lib/listaVerificacao';
import { licitacoesPncpService } from '@/services/licitacoesPncp';
import { carregarModeloLista, lerDocumentosDoProcesso, localizarItensComIa } from '@/services/listaVerificacao';

type ModeloLista = (typeof MODELOS_LISTA)[number];
type Rascunho = {
  modelo: ModeloLista;
  arquivo: Uint8Array;
  itens: ItemLista[];
  documentos: DocumentoLido[];
  avisos: string[];
  respostas: RespostaIa[];
};

const SITUACOES: Record<SituacaoItem, { rotulo: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  localizado: { rotulo: 'Localizado', variant: 'default' },
  conferir: { rotulo: 'Conferir', variant: 'secondary' },
  nao_localizado: { rotulo: 'Não localizado', variant: 'destructive' },
  nao_se_aplica: { rotulo: 'Não se aplica', variant: 'outline' },
};

const ORIGENS = { pncp: 'dado do PNCP', documentos: 'lido nos documentos', modelo: 'pelo modelo escolhido', usuario: 'informado por você' } as const;

const CAMPOS_CONTEXTO: Array<{ campo: keyof ContextoLista; rotulo: string; opcoes: Array<{ id: string; texto: string; valor: ContextoLista[keyof ContextoLista] }> }> = [
  { campo: 'registroPrecos', rotulo: 'Registro de preços', opcoes: [{ id: 'sim', texto: 'Sim', valor: true }, { id: 'nao', texto: 'Não', valor: false }] },
  { campo: 'objeto', rotulo: 'Objeto', opcoes: [{ id: 'compra', texto: 'Compra', valor: 'compra' }, { id: 'servico', texto: 'Serviço', valor: 'servico' }, { id: 'misto', texto: 'Compra e serviço', valor: 'misto' }] },
  { campo: 'continuo', rotulo: 'Contratação continuada', opcoes: [{ id: 'sim', texto: 'Sim', valor: true }, { id: 'nao', texto: 'Não', valor: false }] },
];

type Props = { suapId: string; processo: string; campusNome?: string; onVoltar: () => void; onFechar: () => void };

/** Rascunho da lista de verificação da AGU: a IA localiza os documentos, a pessoa confere e gera o documento. */
export function ListaVerificacaoPainel({ suapId, processo, campusNome, onVoltar, onFechar }: Props) {
  const [andamento, setAndamento] = useState('');
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [contexto, setContexto] = useState<ContextoIdentificado | null>(null);
  const [editadas, setEditadas] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState<SituacaoItem | null>(null);
  const [minutas, setMinutas] = useState<MinutaEditavel[]>([]);

  const gerar = useMutation({
    mutationFn: async (modelo: ModeloLista) => {
      // O pregão só está no PNCP depois de publicado; antes disso, vale o que os documentos dizem.
      const [arquivo, pregoes, { documentos, avisos }] = await Promise.all([
        carregarModeloLista(modelo.url),
        processo ? licitacoesPncpService.buscarPregoesDoProcesso(processo).catch(() => []) : Promise.resolve([]),
        lerDocumentosDoProcesso(suapId, setAndamento),
      ]);
      const itens = lerItensDoModelo(arquivo);
      const srps = new Set(pregoes.map((p) => p.srp).filter((v): v is boolean => typeof v === 'boolean'));
      const srp = srps.size === 1 ? [...srps][0] : null;
      const itensParaIa = filtrarItensParaIa(itens, {
        registroPrecos: srp,
        objeto: modelo.fixo.objeto ?? null,
        continuo: modelo.fixo.continuo ?? null,
      });
      const respostas = await localizarItensComIa(itensParaIa, documentos, setAndamento);
      return { modelo, arquivo, itens, documentos, avisos, respostas, srp };
    },
    onSuccess: ({ srp, ...novo }) => {
      setContexto(identificarContexto(novo.modelo.fixo, srp, novo.respostas, novo.documentos));
      setEditadas({});
      setFiltro(null);
      setRascunho(novo);
    },
  });

  const avaliacoes = useMemo(
    () => (rascunho && contexto ? avaliarItens(rascunho.itens, rascunho.respostas, rascunho.documentos, contexto) : {}),
    [rascunho, contexto],
  );
  const respostaDe = (id: string) => editadas[id] ?? avaliacoes[id]?.resposta ?? '';
  const editar = (id: string, texto: string) => setEditadas((atual) => ({ ...atual, [id]: texto }));
  const pendentes = rascunho?.itens.filter((i) => /^\[|^\s*$/.test(respostaDe(i.id))).length ?? 0;

  const mudarContexto = (campo: keyof ContextoLista, valor: ContextoLista[keyof ContextoLista]) => setContexto((atual) => atual && ({
    ...atual,
    [campo]: valor,
    origens: { ...atual.origens, [campo]: { evidencia: null, origem: 'usuario' } },
  }));

  const abrirDocumento = () => {
    if (!rascunho) return;
    try {
      const respostas = Object.fromEntries(rascunho.itens.map((i) => [i.id, respostaDe(i.id).trim() || '[Preencher]']));
      const orgao = `Instituto Federal de Educação, Ciência e Tecnologia do Rio Grande do Norte${campusNome ? ` – Campus ${campusNome.replace(/^campus\s+/i, '')}` : ''}`;
      const bytes = preencherListaDocx(rascunho.arquivo, orgao, respostas);
      const html = docxParaHtml(bytes);
      setMinutas([{
        chave: rascunho.modelo.id,
        rotulo: rascunho.modelo.titulo,
        titulo: `Lista de verificação — ${rascunho.modelo.titulo}`,
        html,
        nomeArquivo: `Lista_verificacao_${(processo || suapId).replace(/[^\d]+/g, '-')}.docx`,
        assunto: `Lista de Verificação - ${rascunho.modelo.titulo}${processo ? ` - Processo ${processo}` : ''}`,
        aviso: 'Rascunho feito com IA: confira cada localização antes de assinar.',
        original: { html, bytes },
      }]);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : 'Não foi possível montar o documento.');
    }
  };

  const secoes = [...new Set(rascunho?.itens.map((i) => i.secao) ?? [])];
  const visivel = (i: ItemLista) => !filtro || avaliacoes[i.id]?.situacao === filtro;

  return (
    <main className="flex h-screen flex-col bg-surface-card font-ui">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={rascunho ? () => setRascunho(null) : onVoltar} disabled={gerar.isPending}>
          <ArrowLeft className="h-4 w-4" />{rascunho ? 'Outra lista' : 'Outro documento'}
        </Button>
        <h1 className="text-lg font-semibold text-text-primary">Lista de verificação</h1>
        <Button type="button" variant="ghost" size="icon" className="ml-auto" aria-label="Fechar" onClick={onFechar}><X className="h-4 w-4" /></Button>
      </header>

      {!rascunho ? (
        <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 overflow-y-auto px-5 py-6">
          {gerar.isPending ? (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-border p-4 text-sm text-text-primary">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
              <span>{andamento || 'Preparando...'}<span className="mt-1 block text-xs text-muted-foreground">Não feche esta janela.</span></span>
            </p>
          ) : (
            <>
              <p className="text-sm text-text-primary">Qual lista deseja preencher? A IA lê os documentos deste processo e indica onde está cada item.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {MODELOS_LISTA.map((modelo) => (
                  <button key={modelo.id} type="button" onClick={() => gerar.mutate(modelo)} className="rounded-lg border border-border p-4 text-left hover:border-primary hover:bg-primary/5">
                    <span className="block text-sm font-semibold text-text-primary">{modelo.titulo}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{modelo.texto}</span>
                  </button>
                ))}
              </div>
              {gerar.isError ? <p role="alert" className="text-sm text-destructive">{gerar.error instanceof Error ? gerar.error.message : 'Não foi possível gerar a lista.'}</p> : null}
              <p className="text-xs text-muted-foreground">O conteúdo dos documentos (incluindo páginas escaneadas) é enviado ao Gemini com a sua chave. O rascunho não fica salvo no SIAGES.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            {rascunho.avisos.length ? (
              <div role="alert" className="rounded-lg border border-border p-3 text-sm text-text-primary">
                <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-destructive" />Nem tudo foi lido. Confira estes documentos:</p>
                <ul className="mt-1 list-disc pl-9 text-xs text-muted-foreground">{rascunho.avisos.map((aviso) => <li key={aviso}>{aviso}</li>)}</ul>
              </div>
            ) : null}

            <section aria-label="Dados da licitação" className="grid gap-3 sm:grid-cols-3">
              {contexto ? CAMPOS_CONTEXTO.map(({ campo, rotulo, opcoes }) => {
                const { evidencia, origem } = contexto.origens[campo];
                return (
                  <div key={campo} className="space-y-1">
                    <Label htmlFor={`contexto-${campo}`} className="text-xs">{rotulo}</Label>
                    <Select value={opcoes.find((o) => o.valor === contexto[campo])?.id ?? ''} onValueChange={(id) => mudarContexto(campo, opcoes.find((o) => o.id === id)?.valor ?? null)}>
                      <SelectTrigger id={`contexto-${campo}`}><SelectValue placeholder="Não identificado" /></SelectTrigger>
                      <SelectContent>{opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.texto}</SelectItem>)}</SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground" title={evidencia?.trecho}>{evidencia ? localizacao(evidencia) : origem ? ORIGENS[origem] : 'Informe se souber'}</p>
                  </div>
                );
              }) : null}
            </section>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar itens">
              <Button type="button" size="sm" variant={filtro ? 'outline' : 'default'} aria-pressed={!filtro} onClick={() => setFiltro(null)}>Todos ({rascunho.itens.length})</Button>
              {(Object.keys(SITUACOES) as SituacaoItem[]).map((s) => (
                <Button key={s} type="button" size="sm" variant={filtro === s ? 'default' : 'outline'} aria-pressed={filtro === s} onClick={() => setFiltro(s)}>
                  {SITUACOES[s].rotulo} ({rascunho.itens.filter((i) => avaliacoes[i.id]?.situacao === s).length})
                </Button>
              ))}
            </div>

            {secoes.map((secao) => {
              const itens = rascunho.itens.filter((i) => i.secao === secao && visivel(i));
              return itens.length ? (
                <section key={secao} aria-label={secao} className="space-y-2">
                  <h2 className="text-xs font-semibold text-muted-foreground">{secao}</h2>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {itens.map((item) => {
                      const avaliacao = avaliacoes[item.id];
                      const situacao = SITUACOES[avaliacao.situacao];
                      return (
                        <li key={item.id} className="grid gap-3 p-3 lg:grid-cols-2">
                          <div className="min-w-0 space-y-1">
                            <Badge variant={situacao.variant}>{situacao.rotulo}</Badge>
                            <p className="whitespace-pre-line text-sm text-text-primary">{item.texto}</p>
                          </div>
                          <div className="min-w-0 space-y-1">
                            <Textarea aria-label={`Localização: ${item.texto.slice(0, 80)}`} rows={2} value={respostaDe(item.id)} onChange={(e) => editar(item.id, e.target.value)} />
                            {avaliacao.evidencias.map((evidencia) => (
                              <p key={localizacao(evidencia)} className="text-xs text-muted-foreground">
                                “{evidencia.trecho}”{' '}
                                <a href={evidencia.doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                                  Abrir documento<ExternalLink className="h-3 w-3" />
                                </a>
                              </p>
                            ))}
                            {avaliacao.situacao === 'conferir' && avaliacao.motivo ? <p className="text-xs text-text-primary">{avaliacao.motivo}</p> : null}
                            {avaliacao.situacao === 'conferir' && avaliacao.evidencias.length > 0 && respostaDe(item.id).startsWith('[') ? (
                              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => editar(item.id, avaliacao.evidencias.map(localizacao).join('; '))}>
                                <Check className="h-4 w-4" />Conferi, está certo
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null;
            })}
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">{pendentes ? `${pendentes} item(ns) para conferir ou preencher` : 'Todos os itens preenchidos'} · {rascunho.documentos.length} documento(s) lido(s)</p>
            <Button type="button" className="gap-2" onClick={abrirDocumento}><FileCheck2 className="h-4 w-4" />Gerar documento</Button>
          </footer>
        </>
      )}
      <MinutaEditorDialog minutas={minutas} onChange={setMinutas} onRegerar={async (atual) => ({ ...atual, html: atual.original?.html ?? atual.html })} chaveModeloSuap="siages-lista-verificacao-suap-modelo" />
    </main>
  );
}
