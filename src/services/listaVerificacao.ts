import {
  ehListaDeVerificacao,
  montarLotes,
  type DocumentoLido,
  type ItemLista,
  type RespostaIa,
} from '@/lib/listaVerificacao';
import { SUAP_EXTENSION_ORIGIN } from '@/lib/suapExtensionDispatch';
import { supabase } from '@/lib/supabase';

/** Cabe no limite por minuto das chaves gratuitas do Gemini. */
const LIMITE_LOTE = 480_000;
const MAX_PAGINAS_OCR = 40;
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

/** Lê, um por vez, os documentos do processo aberto no SUAP. */
export async function lerDocumentosDoProcesso(suapId: string, onProgresso: (texto: string) => void): Promise<LeituraProcesso> {
  onProgresso('Listando os documentos do processo...');
  const { lista, total } = await pedir('list', suapId, {}, ESPERA_RELACAO_MS, (p) => (
    Array.isArray(p.documents) ? { lista: p.documents as DocumentoSuap[], total: Number(p.total) || 0 } : undefined
  ), 'A extensão não respondeu. Atualize a extensão do SIAGES para a versão 1.9.170 ou mais nova, recarregue a página do SUAP e tente de novo.');

  const documentos: DocumentoLido[] = [];
  const avisos: string[] = [];
  if (total > lista.length) avisos.push(`O processo tem ${total} documentos; só os ${lista.length} primeiros foram lidos.`);
  let ocrRestante = MAX_PAGINAS_OCR;
  // Carregado antes do laço: se falhar, para tudo em vez de marcar cada PDF como não lido.
  const leitorPdf = lista.some((d) => d.kind === 'pdf')
    ? await import('@/services/pdfPaginasService').catch(() => { throw new Error('Não foi possível carregar o leitor de PDF. Recarregue a página do SUAP e tente de novo.'); })
    : null;

  for (const [i, item] of lista.entries()) {
    if (ehListaDeVerificacao(item.title)) continue;
    const andamento = `Lendo documento ${i + 1} de ${lista.length}: ${item.title}`;
    onProgresso(andamento);
    try {
      const conteudo = await pedir('document', suapId, { documentId: item.id }, ESPERA_DOCUMENTO_MS, (p) => {
        const doc = p.document as ConteudoSuap | undefined;
        return doc?.id === item.id ? doc : undefined;
      }, 'o SUAP demorou para responder');
      if (conteudo.error) throw new Error(conteudo.error);

      let paginas: string[];
      if (conteudo.bytes && leitorPdf) {
        const lido = await leitorPdf.lerPaginasPdf(conteudo.bytes, ocrRestante, (pagina) => onProgresso(`${andamento} (página ${pagina}, escaneada)`));
        ocrRestante -= lido.ocr;
        paginas = lido.paginas;
        if (lido.semLeitura.length) avisos.push(`${item.title}: ${lido.semLeitura.length} página(s) escaneada(s) sem leitura (${lido.semLeitura.slice(0, 8).join(', ')}${lido.semLeitura.length > 8 ? '...' : ''}).`);
      } else {
        paginas = [conteudo.text ?? ''];
      }
      if (!paginas.some((p) => p.trim())) throw new Error('sem texto legível');
      documentos.push({ ref: `D${documentos.length + 1}`, suapId: item.id, titulo: item.title, tipo: item.type, url: urlDocumento(item), paginado: item.kind === 'pdf', paginas });
    } catch (erro) {
      avisos.push(`${item.title}: não foi lido (${erro instanceof Error ? erro.message : 'falha na leitura'}).`);
    }
  }
  if (!documentos.length) throw new Error('Nenhum documento do processo pôde ser lido.');
  return { documentos, avisos };
}

async function chamarIa(itens: ItemLista[], documentos: string, aoEsperar: () => void): Promise<RespostaIa> {
  for (let tentativa = 0; ; tentativa += 1) {
    const { data, error } = await supabase.functions.invoke<RespostaIa>('gerar-lista-verificacao', { body: { itens, documentos } });
    if (!error && data) return data;
    const resposta = (error as { context?: unknown } | null)?.context;
    const corpo = resposta instanceof Response ? await resposta.clone().json().catch(() => null) as { code?: string; error?: string } | null : null;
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
