import type { PDFPageProxy } from 'pdfjs-dist';
import type { Scheduler as TesseractScheduler, Worker as TesseractWorker } from 'tesseract.js';
import { binarizeAndRemoveGridLines, isBlankImageData } from '@/lib/ocrPreprocess';

/**
 * OCR de paginas de PDF que so tem imagem (sem camada de texto).
 *
 * O tesseract.js e carregado sob demanda (import dinamico) e todos os seus arquivos pesados
 * (worker, nucleo WebAssembly e idioma portugues) sao servidos pelo proprio app em /ocr,
 * copiados de node_modules por `scripts/copy-ocr-assets.mjs`. Nada e baixado de CDN externa.
 */

/** Largura em pixels alvo do maior lado da pagina renderizada (~300 dpi em A4). */
const TARGET_LONG_SIDE_PX = 3500;
const MAX_RENDER_SCALE = 4.2;
const MAX_WORKERS = 4;

export interface PdfOcrSessionOptions {
  /** Maior lado em pixels da pagina renderizada (padrao: 3500 para tabelas densas). */
  targetLongSidePx?: number;
  /** Escala maxima de renderizacao do pdf.js (padrao: 4.2). */
  maxRenderScale?: number;
  /** Binariza e remove grades de tabela antes do OCR (padrao: true). */
  removeGridLines?: boolean;
  /** Numero de workers Tesseract em paralelo (padrao: 1). */
  concurrency?: number;
  /** Pula paginas praticamente em branco antes de rodar o Tesseract (padrao: false). */
  skipBlankPages?: boolean;
}

export interface PdfJpegRenderOptions {
  targetLongSidePx?: number;
  maxRenderScale?: number;
  quality?: number;
  skipBlankPages?: boolean;
}

export interface PdfOcrSession {
  /** Renderiza a pagina, prepara a imagem e devolve o texto reconhecido. */
  recognizePage: (page: PDFPageProxy) => Promise<string>;
  /** Libera os workers do Tesseract. Seguro chamar mais de uma vez. */
  dispose: () => Promise<void>;
}

function absoluteAssetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  // O worker do Tesseract roda a partir de um blob:, entao precisa de URLs absolutas.
  return new URL(`${base.replace(/\/$/, '')}/ocr/${path}`, window.location.href).href;
}

type TesseractModule = typeof import('tesseract.js');

async function loadTesseract(): Promise<TesseractModule> {
  const mod = (await import('tesseract.js')) as TesseractModule & { default?: TesseractModule };
  return mod.createWorker ? mod : (mod.default as TesseractModule);
}

async function renderPageToCanvas(
  page: PDFPageProxy,
  options: { targetLongSidePx: number; maxRenderScale: number; removeGridLines: boolean; skipBlankPages: boolean },
): Promise<{ canvas: HTMLCanvasElement | null; blank: boolean }> {
  const base = page.getViewport({ scale: 1 });
  const longest = Math.max(base.width, base.height, 1);
  const scale = Math.min(options.maxRenderScale, options.targetLongSidePx / longest);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);

  const context = canvas.getContext('2d', { willReadFrequently: options.removeGridLines || options.skipBlankPages });
  if (!context) throw new Error('Canvas 2D indisponivel para renderizar a pagina do PDF.');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;

  if (options.removeGridLines || options.skipBlankPages) {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (options.skipBlankPages && isBlankImageData(image.data, canvas.width, canvas.height)) {
      canvas.width = 0;
      canvas.height = 0;
      return { canvas: null, blank: true };
    }
    if (options.removeGridLines) {
      binarizeAndRemoveGridLines(image.data, canvas.width, canvas.height);
      context.putImageData(image, 0, 0);
    }
  }

  return { canvas, blank: false };
}

/**
 * Renderiza uma pagina de PDF em JPEG leve (base64 sem prefixo `data:`) para transcricao por IA.
 * Paginas praticamente em branco retornam `{ base64: '', blank: true }` sem gerar JPEG.
 */
export async function renderPageToJpegBase64(
  page: PDFPageProxy,
  options: PdfJpegRenderOptions = {},
): Promise<{ base64: string; blank: boolean }> {
  const { canvas, blank } = await renderPageToCanvas(page, {
    targetLongSidePx: options.targetLongSidePx ?? 1400,
    maxRenderScale: options.maxRenderScale ?? 2.5,
    removeGridLines: false,
    skipBlankPages: options.skipBlankPages ?? true,
  });
  if (blank || !canvas) return { base64: '', blank: true };
  try {
    const dataUrl = canvas.toDataURL('image/jpeg', options.quality ?? 0.72);
    const comma = dataUrl.indexOf(',');
    return { base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl, blank: false };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function suggestedOcrConcurrency(): number {
  const cores = typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
    ? navigator.hardwareConcurrency
    : 2;
  return Math.max(1, Math.min(MAX_WORKERS - 1, Math.floor(cores - 1) || 1));
}

type OcrEngine =
  | { kind: 'worker'; worker: TesseractWorker }
  | { kind: 'scheduler'; scheduler: TesseractScheduler };

export function createPdfOcrSession(options: PdfOcrSessionOptions = {}): PdfOcrSession {
  const targetLongSidePx = options.targetLongSidePx ?? TARGET_LONG_SIDE_PX;
  const maxRenderScale = options.maxRenderScale ?? MAX_RENDER_SCALE;
  const removeGridLines = options.removeGridLines ?? true;
  const skipBlankPages = options.skipBlankPages ?? false;
  const concurrency = Math.max(1, Math.min(MAX_WORKERS, Math.floor(options.concurrency ?? 1)));
  let enginePromise: Promise<OcrEngine> | null = null;

  const createSingleWorker = async (mod: TesseractModule) => {
    const worker = await mod.createWorker('por', mod.OEM.LSTM_ONLY, {
      workerPath: absoluteAssetUrl('worker.min.js'),
      corePath: absoluteAssetUrl('core'),
      langPath: absoluteAssetUrl('lang'),
      gzip: true,
    });
    await worker.setParameters({ tessedit_pageseg_mode: mod.PSM.SINGLE_BLOCK });
    return worker;
  };

  const getEngine = () => {
    if (!enginePromise) {
      enginePromise = (async (): Promise<OcrEngine> => {
        const mod = await loadTesseract();
        if (concurrency <= 1 || typeof mod.createScheduler !== 'function') {
          return { kind: 'worker', worker: await createSingleWorker(mod) };
        }
        const scheduler = mod.createScheduler();
        const workers = await Promise.all(Array.from({ length: concurrency }, () => createSingleWorker(mod)));
        workers.forEach((w) => scheduler.addWorker(w));
        return { kind: 'scheduler', scheduler };
      })();
      // Se a inicializacao falhar, permite nova tentativa na proxima pagina.
      enginePromise.catch(() => {
        enginePromise = null;
      });
    }
    return enginePromise;
  };

  return {
    async recognizePage(page) {
      const { canvas, blank } = await renderPageToCanvas(page, {
        targetLongSidePx,
        maxRenderScale,
        removeGridLines,
        skipBlankPages,
      });
      if (blank || !canvas) return '';
      try {
        const engine = await getEngine();
        const result = engine.kind === 'scheduler'
          ? await engine.scheduler.addJob('recognize', canvas)
          : await engine.worker.recognize(canvas);
        return result.data.text;
      } finally {
        // Libera a memoria do bitmap grande mesmo em caso de erro.
        canvas.width = 0;
        canvas.height = 0;
      }
    },
    async dispose() {
      const pending = enginePromise;
      enginePromise = null;
      if (!pending) return;
      try {
        const engine = await pending;
        if (engine.kind === 'scheduler') {
          await engine.scheduler.terminate();
        } else {
          await engine.worker.terminate();
        }
      } catch {
        // worker que nem chegou a iniciar: nada a liberar
      }
    },
  };
}
