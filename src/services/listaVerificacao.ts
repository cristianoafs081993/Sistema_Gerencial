import {
  ehListaDeVerificacao,
  montarLotes,
  selecionarPaginasParaOcr,
  type DocumentoLido,
  type ItemLista,
  type RespostaIa,
} from '@/lib/listaVerificacao';
import { SUAP_EXTENSION_ORIGIN } from '@/lib/suapExtensionDispatch';
import { supabase } from '@/lib/supabase';

/** Cabe no limite por minuto das chaves gratuitas do Gemini. */
const LIMITE_LOTE = 480_000;
const MAX_PAGINAS_OCR = 40;
const CONCORRENCIA_DOWNLOAD = 4;
const MAX_PAGINAS_LOTE_OCR = 6;
const MAX_BASE64_LOTE_OCR = 2_400_000;
const MAX_CACHE_DOCUMENTOS = 500;
const ESPERA_RELACAO_MS = 10_000;
const ESPERA_DOCUMENTO_MS = 90_000;
const ESPERA_LIMITE_MS = 60_000;

export type LeituraProcesso = {
  documentos: DocumentoLido[];
  /** Documentos ou páginas que ninguém leu: a pessoa precisa conferir. */
  avisos: string[];
};

type DocumentoSuap = { id: string; title: string; type: string; kind: 'text' | 'pdf' };
type ConteudoSuap = DocumentoSuap & { text?: string; bytes?: ArrayBuffer; error?: string };
type CacheDocumento = { paginas: string[]; semLeitura: number[] };
type ErroEdge = { code?: string; error?: string };
type RespostaTranscricao = { paginas?: Array<{ id?: unknown; texto?: unknown }> };

const cacheDocumentos = new Map<string, CacheDocumento>();

export function limparCacheDocumentosLista() {
  cacheDocumentos.clear();
}

function salvarNoCache(chave: string, valor: CacheDocumento) {
  if (cacheDocumentos.size >= MAX_CACHE_DOCUMENTOS) {
    const primeira = cacheDocumentos.keys().next().value;
    if (primeira !== undefined) cacheDocumentos.delete(primeira);
  }
  cacheDocumentos.set(chave, valor);
}

/** Pede algo à extensão (janela do SUAP) e espera a resposta deste processo. */
function pedir<T>(tipo: string, suapId: string, dados: Record<string, unknown>, esperaMs: number, aceitar: (payload: Record<string, unknown>) => T | undefined, erroTempo: string) {
  return new Promise<T>((resolve, reject) => {
    const encerrar = () => {
      clearTimeout(timer);
      window.removeEventListener('message', receber);
    };
    const receber = (event: MessageEvent) => {
      if (event.origin !== SUAP_EXTENSION_ORIGIN || event.source !== window.parent) return;
      const msg = event.data as { source?: string; type?: string; version?: number; payload?: Record<string, unknown> } | null;
      if (msg?.source !== 'siages-suap-extension' || msg.type !== `siages:suap-checklist-${tipo}-result` || msg.version !== 1 || msg.payload?.suapId !== suapId) return;
      const valor = aceitar(msg.payload);
      if (valor === undefined) return;
      encerrar();
      resolve(valor);
    };
    const timer = setTimeout(() => { encerrar(); reject(new Error(erroTempo)); }, esperaMs);
    window.addEventListener('message', receber);
    window.parent.postMessage({ source: 'siages', type: `siages:suap-checklist-${tipo}-request`, version: 1, payload: { suapId, ...dados } }, SUAP_EXTENSION_ORIGIN);
  });
}

function urlDocumento({ id, kind }: DocumentoSuap) {
  return `${SUAP_EXTENSION_ORIGIN}/documento_eletronico/visualizar_documento${kind === 'pdf' ? '_digitalizado' : ''}/${id}/`;
}

async function lerErroEdge(error: unknown): Promise<ErroEdge | null> {
  const resposta = (error as { context?: unknown } | null)?.context;
  return resposta instanceof Response ? await resposta.clone().json().catch(() => null) as ErroEdge | null : null;
}

type PaginaRenderizada = {
  id: string;
  docIndex: number;
  pagina: number;
  base64: string;
};

function agruparLotesTranscricao(paginas: PaginaRenderizada[]): PaginaRenderizada[][] {
  const lotes: PaginaRenderizada[][] = [];
  let atual: PaginaRenderizada[] = [];
  let bytesAtual = 0;
  for (const item of paginas) {
    if (atual.length >= MAX_PAGINAS_LOTE_OCR || (atual.length > 0 && bytesAtual + item.base64.length > MAX_BASE64_LOTE_OCR)) {
      lotes.push(atual);
      atual = [];
      bytesAtual = 0;
    }
    atual.push(item);
    bytesAtual += item.base64.length;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

async function transcreverLoteComIa(lote: PaginaRenderizada[]): Promise<{ textos: Map<string, string> | null; erroFatal?: string }> {
  const { data, error } = await supabase.functions.invoke<RespostaTranscricao>('gerar-lista-verificacao', {
    body: {
      acao: 'transcrever',
      paginas: lote.map((p) => ({ id: p.id, mimeType: 'image/jpeg', data: p.base64 })),
    },
  });
  if (error || !data || !Array.isArray(data.paginas)) {
    const corpo = await lerErroEdge(error);
    if (corpo?.code === 'GEMINI_KEY_REQUIRED') {
      return { textos: null, erroFatal: corpo.error || 'Cadastre sua chave do Gemini para continuar.' };
    }
    return { textos: null };
  }
  const textos = new Map<string, string>();
  for (const item of data.paginas) {
    if (typeof item?.id === 'string' && typeof item?.texto === 'string') {
      textos.set(item.id, item.texto.trim());
    }
  }
  return { textos };
}

type EntradaLeitura = {
  item: DocumentoSuap;
  paginas: string[];
  semLeitura: number[];
  paginasSemTexto: number[];
  bytes: ArrayBuffer | null;
  erro: string | null;
  doCache: boolean;
};

/**
 * Lê os documentos do processo aberto no SUAP com download concorrente, cache por documento
 * na sessão, priorização de páginas escaneadas e transcrição em lote via Gemini Vision
 * (com fallback automático para OCR local leve e paralelo).
 */
export async function lerDocumentosDoProcesso(suapId: string, onProgresso: (texto: string) => void): Promise<LeituraProcesso> {
  onProgresso('Listando os documentos do processo...');
  const { lista, total } = await pedir('list', suapId, {}, ESPERA_RELACAO_MS, (p) => (
    Array.isArray(p.documents) ? { lista: p.documents as DocumentoSuap[], total: Number(p.total) || 0 } : undefined
  ), 'A extensão não respondeu. Atualize a extensão do SIAGES para a versão 1.9.170 ou mais nova, recarregue a página do SUAP e tente de novo.');

  const avisos: string[] = [];
  if (total > lista.length) avisos.push(`O processo tem ${total} documentos; só os ${lista.length} primeiros foram lidos.`);

  const elegiveis = lista.filter((item) => !ehListaDeVerificacao(item.title));
  const precisaLeitorPdf = elegiveis.some((d) => d.kind === 'pdf' && !cacheDocumentos.has(`${suapId}:${d.id}`));
  // Carregado antes do laço: se falhar, para tudo em vez de marcar cada PDF como não lido.
  const leitorPdf = precisaLeitorPdf
    ? await import('@/services/pdfPaginasService').catch(() => { throw new Error('Não foi possível carregar o leitor de PDF. Recarregue a página do SUAP e tente de novo.'); })
    : null;

  const entradas: EntradaLeitura[] = new Array(elegiveis.length);
  let cursor = 0;
  let concluidos = 0;

  const baixarWorker = async () => {
    while (cursor < elegiveis.length) {
      const idx = cursor;
      cursor += 1;
      const item = elegiveis[idx];
      const chaveCache = `${suapId}:${item.id}`;
      const emCache = cacheDocumentos.get(chaveCache);

      if (emCache) {
        concluidos += 1;
        onProgresso(`Lendo documentos (${concluidos} de ${elegiveis.length}): ${item.title}`);
        entradas[idx] = { item, paginas: [...emCache.paginas], semLeitura: [...emCache.semLeitura], paginasSemTexto: [], bytes: null, erro: null, doCache: true };
        continue;
      }

      onProgresso(`Lendo documento ${Math.min(concluidos + 1, elegiveis.length)} de ${elegiveis.length}: ${item.title}`);
      try {
        const conteudo = await pedir('document', suapId, { documentId: item.id }, ESPERA_DOCUMENTO_MS, (p) => {
          const doc = p.document as ConteudoSuap | undefined;
          return doc?.id === item.id ? doc : undefined;
        }, 'o SUAP demorou para responder');
        if (conteudo.error) throw new Error(conteudo.error);

        if (conteudo.bytes && leitorPdf) {
          const { paginas, paginasSemTexto } = await leitorPdf.extrairTextoPdf(conteudo.bytes);
          entradas[idx] = {
            item,
            paginas,
            semLeitura: [],
            paginasSemTexto,
            bytes: paginasSemTexto.length ? conteudo.bytes : null,
            erro: null,
            doCache: false,
          };
          if (!paginasSemTexto.length && paginas.some((p) => p.trim())) {
            salvarNoCache(chaveCache, { paginas: [...paginas], semLeitura: [] });
          }
        } else {
          const paginas = [conteudo.text ?? ''];
          entradas[idx] = { item, paginas, semLeitura: [], paginasSemTexto: [], bytes: null, erro: null, doCache: false };
          if (paginas.some((p) => p.trim())) {
            salvarNoCache(chaveCache, { paginas: [...paginas], semLeitura: [] });
          }
        }
      } catch (erro) {
        entradas[idx] = {
          item,
          paginas: [],
          semLeitura: [],
          paginasSemTexto: [],
          bytes: null,
          erro: erro instanceof Error ? erro.message : 'falha na leitura',
          doCache: false,
        };
      } finally {
        concluidos += 1;
      }
    }
  };

  const numWorkers = Math.max(1, Math.min(CONCORRENCIA_DOWNLOAD, elegiveis.length));
  await Promise.all(Array.from({ length: numWorkers }, () => baixarWorker()));

  // Fase 2: OCR inteligente apenas nas páginas escaneadas selecionadas por prioridade.
  const candidatosOcr = entradas
    .map((entrada, docIndex) => ({ entrada, docIndex }))
    .filter(({ entrada }) => !entrada.erro && entrada.bytes && entrada.paginasSemTexto.length > 0);

  if (candidatosOcr.length > 0 && leitorPdf) {
    const plano = selecionarPaginasParaOcr(
      candidatosOcr.map(({ entrada, docIndex }) => ({
        id: String(docIndex),
        titulo: entrada.item.title,
        tipo: entrada.item.type,
        paginasEscaneadas: entrada.paginasSemTexto,
      })),
      MAX_PAGINAS_OCR,
    );

    const renderizadas: PaginaRenderizada[] = [];
    const fallbackPorDoc = new Map<number, number[]>();
    const adicionarFallback = (docIndex: number, pagina: number) => {
      const listaDoc = fallbackPorDoc.get(docIndex) ?? [];
      if (!listaDoc.includes(pagina)) listaDoc.push(pagina);
      fallbackPorDoc.set(docIndex, listaDoc);
    };

    const totalAlvo = candidatosOcr.reduce((acc, { docIndex }) => acc + (plano[String(docIndex)]?.selecionadas.length ?? 0), 0);
    let preparadas = 0;

    for (const { entrada, docIndex } of candidatosOcr) {
      const { selecionadas, puladas } = plano[String(docIndex)];
      entrada.semLeitura.push(...puladas);
      if (!selecionadas.length || !entrada.bytes) continue;
      try {
        const jpegs = await leitorPdf.renderizarPaginasPdfJpeg(entrada.bytes, selecionadas, (pagina) => {
          preparadas += 1;
          onProgresso(`Preparando páginas escaneadas (${preparadas} de ${totalAlvo}): ${entrada.item.title} (p. ${pagina})`);
        });
        for (const item of jpegs) {
          if (item.blank || !item.base64) continue;
          renderizadas.push({
            id: `d${docIndex}p${item.pagina}`,
            docIndex,
            pagina: item.pagina,
            base64: item.base64,
          });
        }
      } catch {
        selecionadas.forEach((pagina) => adicionarFallback(docIndex, pagina));
      }
    }

    // Opção A: transcrição rápida em lotes via Gemini Vision (gemini-2.5-flash-lite).
    const lotesOcr = agruparLotesTranscricao(renderizadas);
    let transcritas = 0;
    let iaIndisponivel = false;

    for (const lote of lotesOcr) {
      if (iaIndisponivel) {
        lote.forEach((p) => adicionarFallback(p.docIndex, p.pagina));
        continue;
      }
      onProgresso(`Lendo páginas escaneadas com IA (${Math.min(transcritas + lote.length, renderizadas.length)} de ${renderizadas.length})...`);
      const { textos, erroFatal } = await transcreverLoteComIa(lote);
      if (erroFatal) throw new Error(erroFatal);
      if (!textos) {
        iaIndisponivel = true;
        lote.forEach((p) => adicionarFallback(p.docIndex, p.pagina));
        continue;
      }
      for (const item of lote) {
        if (textos.has(item.id)) {
          const texto = textos.get(item.id) ?? '';
          if (texto) entradas[item.docIndex].paginas[item.pagina - 1] = texto;
        } else {
          adicionarFallback(item.docIndex, item.pagina);
        }
      }
      transcritas += lote.length;
    }

    // Fallback: sessão OCR local leve e paralela reutilizada entre todos os PDFs pendentes.
    if (fallbackPorDoc.size > 0) {
      const totalFallback = Array.from(fallbackPorDoc.values()).reduce((acc, p) => acc + p.length, 0);
      let lidasLocal = 0;
      let sessaoLocal: Awaited<ReturnType<typeof leitorPdf.criarSessaoOcrLeve>> | null = null;
      try {
        sessaoLocal = await leitorPdf.criarSessaoOcrLeve();
        for (const [docIndex, paginasAlvo] of fallbackPorDoc.entries()) {
          const entrada = entradas[docIndex];
          if (!entrada.bytes) continue;
          const { textos, falhas } = await leitorPdf.ocrPaginasPdfLocal(
            entrada.bytes,
            paginasAlvo,
            sessaoLocal.sessao,
            sessaoLocal.concorrencia,
            (pagina) => {
              lidasLocal += 1;
              onProgresso(`Lendo páginas escaneadas localmente (${lidasLocal} de ${totalFallback}): ${entrada.item.title} (p. ${pagina})`);
            },
          );
          for (const [paginaStr, texto] of Object.entries(textos)) {
            if (texto) entrada.paginas[Number(paginaStr) - 1] = texto;
          }
          entrada.semLeitura.push(...falhas);
        }
      } catch {
        for (const [docIndex, paginasAlvo] of fallbackPorDoc.entries()) {
          entradas[docIndex].semLeitura.push(...paginasAlvo);
        }
      } finally {
        await sessaoLocal?.sessao.dispose();
      }
    }

    // Libera os ArrayBuffers dos PDFs e atualiza o cache de sessão.
    for (const { entrada } of candidatosOcr) {
      entrada.bytes = null;
      entrada.semLeitura = [...new Set(entrada.semLeitura)].sort((a, b) => a - b);
      if (entrada.paginas.some((p) => p.trim())) {
        salvarNoCache(`${suapId}:${entrada.item.id}`, {
          paginas: [...entrada.paginas],
          semLeitura: [...entrada.semLeitura],
        });
      }
    }
  }

  const documentos: DocumentoLido[] = [];
  for (const entrada of entradas) {
    if (!entrada) continue;
    if (entrada.erro) {
      avisos.push(`${entrada.item.title}: não foi lido (${entrada.erro}).`);
      continue;
    }
    if (entrada.semLeitura.length) {
      avisos.push(`${entrada.item.title}: ${entrada.semLeitura.length} página(s) escaneada(s) sem leitura (${entrada.semLeitura.slice(0, 8).join(', ')}${entrada.semLeitura.length > 8 ? '...' : ''}).`);
    }
    if (!entrada.paginas.some((p) => p.trim())) {
      avisos.push(`${entrada.item.title}: não foi lido (sem texto legível).`);
      continue;
    }
    documentos.push({
      ref: `D${documentos.length + 1}`,
      suapId: entrada.item.id,
      titulo: entrada.item.title,
      tipo: entrada.item.type,
      url: urlDocumento(entrada.item),
      paginado: entrada.item.kind === 'pdf',
      paginas: entrada.paginas,
    });
  }

  if (!documentos.length) throw new Error('Nenhum documento do processo pôde ser lido.');
  return { documentos, avisos };
}

async function chamarIa(itens: ItemLista[], documentos: string, aoEsperar: () => void): Promise<RespostaIa> {
  for (let tentativa = 0; ; tentativa += 1) {
    const { data, error } = await supabase.functions.invoke<RespostaIa>('gerar-lista-verificacao', { body: { itens, documentos } });
    if (!error && data) return data;
    const corpo = await lerErroEdge(error);
    if (corpo?.code !== 'LIMITE_POR_MINUTO' || tentativa >= 2) {
      throw new Error(corpo?.error || 'Não foi possível consultar a IA. Tente novamente.');
    }
    aoEsperar();
    await new Promise((r) => setTimeout(r, ESPERA_LIMITE_MS));
  }
}

/** Uma consulta por lote de documentos, em sequência, para respeitar o limite da chave de quem usa. */
export async function localizarItensComIa(itens: ItemLista[], documentos: DocumentoLido[], onProgresso: (texto: string) => void): Promise<RespostaIa[]> {
  const lotes = montarLotes(documentos, LIMITE_LOTE);
  const respostas: RespostaIa[] = [];
  for (const [i, lote] of lotes.entries()) {
    const parte = lotes.length > 1 ? ` (parte ${i + 1} de ${lotes.length})` : '';
    const andamento = `A IA está procurando os itens nos documentos${parte}...`;
    onProgresso(andamento);
    respostas.push(await chamarIa(itens, lote, () => onProgresso(`O Gemini pediu para esperar um minuto. Continuo em seguida${parte}...`)));
  }
  return respostas;
}

export async function carregarModeloLista(url: string) {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error('Não foi possível carregar o modelo da AGU.');
  return new Uint8Array(await resposta.arrayBuffer());
}
