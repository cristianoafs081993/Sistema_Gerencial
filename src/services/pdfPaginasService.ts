import * as pdfjsLib from 'pdfjs-dist';
import * as pdfWorkerAsset from 'pdfjs-dist/build/pdf.worker.min.js?url';

import type { PdfOcrSession } from './pdfOcrService';

const bundledWorkerUrl = (pdfWorkerAsset as { default?: unknown }).default;
pdfjsLib.GlobalWorkerOptions.workerSrc = typeof bundledWorkerUrl === 'string'
  ? bundledWorkerUrl
  : new URL('../../node_modules/pdfjs-dist/build/pdf.worker.min.js', import.meta.url).href;

const MINIMO_POR_PAGINA = 20;

export type PaginasPdf = { paginas: string[]; semLeitura: number[]; ocr: number };
export type TextoPdfExtraido = { paginas: string[]; paginasSemTexto: number[] };
export type PaginaPdfJpeg = { pagina: number; base64: string; blank: boolean };

function extrairTextoItens(items: Array<{ str?: string; hasEOL?: boolean }>): string {
  return items
    .map((item) => (typeof item.str === 'string' ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
    .join('')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Extrai rapidamente a camada de texto de todas as páginas de um PDF sem rodar OCR.
 * Páginas sem camada de texto legível (e não literalmente vazias) voltam em `paginasSemTexto`.
 */
export async function extrairTextoPdf(bytes: ArrayBuffer): Promise<TextoPdfExtraido> {
  const tarefa = pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false, verbosity: 0 });
  try {
    const pdf = await tarefa.promise;
    const paginas: string[] = [];
    const paginasSemTexto: number[] = [];
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      try {
        const conteudo = await page.getTextContent();
        const texto = extrairTextoItens(conteudo.items as Array<{ str?: string; hasEOL?: boolean }>);
        if (texto.replace(/\s/g, '').length < MINIMO_POR_PAGINA) {
          let temOperacoes = true;
          if (typeof page.getOperatorList === 'function') {
            const ops = await page.getOperatorList().catch(() => null);
            if (ops && Array.isArray(ops.fnArray) && ops.fnArray.length === 0) {
              temOperacoes = false;
            }
          }
          if (temOperacoes) paginasSemTexto.push(n);
        }
        paginas.push(texto);
      } finally {
        page.cleanup();
      }
    }
    return { paginas, paginasSemTexto };
  } finally {
    await tarefa.destroy();
  }
}

/**
 * Renderiza apenas as páginas escolhidas de um PDF em JPEG leve (para transcrição via Gemini Vision),
 * descartando automaticamente páginas praticamente em branco.
 */
export async function renderizarPaginasPdfJpeg(
  bytes: ArrayBuffer,
  paginasAlvo: number[],
  onPagina?: (pagina: number) => void,
): Promise<PaginaPdfJpeg[]> {
  if (!paginasAlvo.length) return [];
  const { renderPageToJpegBase64 } = await import('./pdfOcrService');
  const tarefa = pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false, verbosity: 0 });
  try {
    const pdf = await tarefa.promise;
    const resultado: PaginaPdfJpeg[] = [];
    for (const pagina of paginasAlvo) {
      if (pagina < 1 || pagina > pdf.numPages) continue;
      onPagina?.(pagina);
      const page = await pdf.getPage(pagina);
      try {
        const { base64, blank } = await renderPageToJpegBase64(page, {
          targetLongSidePx: 1400,
          maxRenderScale: 2.5,
          quality: 0.72,
          skipBlankPages: true,
        });
        resultado.push({ pagina, base64, blank });
      } finally {
        page.cleanup();
      }
    }
    return resultado;
  } finally {
    await tarefa.destroy();
  }
}

/**
 * Sessão OCR leve e paralela para documentos de licitação (sem remoção pesada de grades de tabela
 * e com resolução reduzida para 1800 px), reutilizável entre múltiplos PDFs do processo.
 */
export async function criarSessaoOcrLeve(): Promise<{ sessao: PdfOcrSession; concorrencia: number }> {
  const { createPdfOcrSession, suggestedOcrConcurrency } = await import('./pdfOcrService');
  const concorrencia = suggestedOcrConcurrency();
  const sessao = createPdfOcrSession({
    targetLongSidePx: 1800,
    maxRenderScale: 2.5,
    removeGridLines: false,
    skipBlankPages: true,
    concurrency: concorrencia,
  });
  return { sessao, concorrencia };
}

/**
 * Roda OCR local (Tesseract) apenas nas páginas alvo de um PDF usando uma sessão reutilizável.
 */
export async function ocrPaginasPdfLocal(
  bytes: ArrayBuffer,
  paginasAlvo: number[],
  sessao: PdfOcrSession,
  concorrencia = 1,
  onOcr?: (pagina: number) => void,
): Promise<{ textos: Record<number, string>; falhas: number[] }> {
  if (!paginasAlvo.length) return { textos: {}, falhas: [] };
  const tarefa = pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false, verbosity: 0 });
  try {
    const pdf = await tarefa.promise;
    const validas = paginasAlvo.filter((p) => p >= 1 && p <= pdf.numPages);
    const textos: Record<number, string> = {};
    const falhas: number[] = [];
    let cursor = 0;

    const worker = async () => {
      while (cursor < validas.length) {
        const pagina = validas[cursor];
        cursor += 1;
        onOcr?.(pagina);
        const page = await pdf.getPage(pagina);
        try {
          textos[pagina] = (await sessao.recognizePage(page)).trim();
        } catch (erro) {
          console.warn(`OCR indisponível na página ${pagina}.`, erro);
          falhas.push(pagina);
        } finally {
          page.cleanup();
        }
      }
    };

    const workers = Math.max(1, Math.min(concorrencia, validas.length));
    await Promise.all(Array.from({ length: workers }, () => worker()));
    falhas.sort((a, b) => a - b);
    return { textos, falhas };
  } finally {
    await tarefa.destroy();
  }
}

/**
 * Texto de cada página do PDF. Página sem texto (escaneada) passa por OCR no próprio navegador, até
 * `maxOcr` páginas; as demais voltam em `semLeitura` para a tela avisar.
 */
export async function lerPaginasPdf(
  bytes: ArrayBuffer,
  maxOcr: number,
  onOcr?: (pagina: number) => void,
  sessaoCompartilhada?: PdfOcrSession,
): Promise<PaginasPdf> {
  const { paginas, paginasSemTexto } = await extrairTextoPdf(bytes);
  if (!paginasSemTexto.length) return { paginas, semLeitura: [], ocr: 0 };

  const alvo = paginasSemTexto.slice(0, Math.max(0, maxOcr));
  const excedentes = paginasSemTexto.slice(alvo.length);
  if (!alvo.length) return { paginas, semLeitura: excedentes, ocr: 0 };

  let sessaoPropria: PdfOcrSession | null = null;
  let concorrencia = 1;
  try {
    const sessao = sessaoCompartilhada ?? await (async () => {
      const criada = await criarSessaoOcrLeve();
      sessaoPropria = criada.sessao;
      concorrencia = criada.concorrencia;
      return criada.sessao;
    })();
    const { textos, falhas } = await ocrPaginasPdfLocal(bytes, alvo, sessao, concorrencia, onOcr);
    for (const [paginaStr, texto] of Object.entries(textos)) {
      const idx = Number(paginaStr) - 1;
      if (texto) paginas[idx] = texto;
    }
    return { paginas, semLeitura: [...falhas, ...excedentes].sort((a, b) => a - b), ocr: alvo.length };
  } finally {
    await sessaoPropria?.dispose();
  }
}
