// Le o texto de cada pagina de um PDF, so texto: sem desenhar paginas e sem rodar JavaScript do PDF.
import pdfjs from "npm:pdfjs-dist@3.11.174/build/pdf.js";
import { layoutPageText, type PdfTextItem } from "./pdf_text_quality.ts";

export async function extractPdfLayoutPages(bytes: Uint8Array, maxPages: number): Promise<string[] | null> {
  let task;
  try {
    task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
    const pdf = await task.promise;
    if (pdf.numPages > maxPages) return null;
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push(layoutPageText(content.items as PdfTextItem[]));
      page.cleanup();
    }
    return pages;
  } catch (error) {
    console.warn("[process-pdf-worker] Could not read the PDF text:", error instanceof Error ? error.message : String(error));
    return null;
  } finally {
    if (task) await task.destroy().catch(() => undefined);
  }
}
