import * as pdfjsLib from 'pdfjs-dist';
import * as pdfWorkerAsset from 'pdfjs-dist/build/pdf.worker.min.js?url';

import type { PdfOcrSession } from './pdfOcrService';

const bundledWorkerUrl = (pdfWorkerAsset as { default?: unknown }).default;
pdfjsLib.GlobalWorkerOptions.workerSrc = typeof bundledWorkerUrl === 'string'
  ? bundledWorkerUrl
  : new URL('../../node_modules/pdfjs-dist/build/pdf.worker.min.js', import.meta.url).href;

const MINIMO_POR_PAGINA = 20;

export type PaginasPdf = { paginas: string[]; semLeitura: number[]; ocr: number };

/**
 * Texto de cada página do PDF. Página sem texto (escaneada) passa por OCR no próprio navegador, até
 * `maxOcr` páginas; as demais voltam em `semLeitura` para a tela avisar.
 */
export async function lerPaginasPdf(bytes: ArrayBuffer, maxOcr: number, onOcr?: (pagina: number) => void): Promise<PaginasPdf> {
  const tarefa = pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 });
  let sessao: PdfOcrSession | null = null;
  try {
    const pdf = await tarefa.promise;
    const paginas: string[] = [];
    const semLeitura: number[] = [];
    let ocr = 0;
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const conteudo = await page.getTextContent();
      let texto = conteudo.items.map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '')).join('').replace(/[ \t]+/g, ' ').trim();
      if (texto.replace(/\s/g, '').length < MINIMO_POR_PAGINA) {
        if (ocr < maxOcr) {
          ocr += 1;
          onOcr?.(n);
          try {
            // Carregado só aqui: sem o OCR, as páginas com texto continuam sendo lidas.
            sessao ??= (await import('./pdfOcrService')).createPdfOcrSession();
            texto = (await sessao.recognizePage(page)).trim() || texto;
          } catch (erro) {
            console.warn(`OCR indisponível na página ${n}.`, erro);
            semLeitura.push(n);
          }
        } else {
          semLeitura.push(n);
        }
      }
      paginas.push(texto);
      page.cleanup();
    }
    return { paginas, semLeitura, ocr };
  } finally {
    await sessao?.dispose();
    await tarefa.destroy();
  }
}
