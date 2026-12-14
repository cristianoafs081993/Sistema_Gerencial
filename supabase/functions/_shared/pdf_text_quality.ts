// Montagem do texto de um PDF pela posicao de cada trecho e avaliacao de cada pagina.
// Sem dependencias, para poder ser testado sem Deno e sem pdfjs.

export type PdfTextItem = {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
};

export type PageTextAssessment = {
  chars: number;
  usable: boolean;
  reason: "ok" | "sem_texto" | "texto_ilegivel";
};

// Uma pagina escaneada sem reconhecimento de texto devolve quase nada.
export const MIN_TEXT_CHARS_PER_PAGE = 100;
// Reconhecimento de texto ruim deixa muitos simbolos estranhos no meio das palavras.
export const MAX_ODD_CHAR_RATIO = 0.15;
const ODD_CHAR = /[^\p{L}\p{N}\s.,;:!?()[\]{}/\\\-–—_%$ºª°"'`´@&*+=<>|#~^]/gu;

// Junta os trechos em linhas pela altura na pagina e separa colunas com " | " quando ha um vao grande,
// para que tabelas continuem legiveis.
export function layoutPageText(items: PdfTextItem[]): string {
  type Piece = { x: number; y: number; end: number; size: number; text: string };
  const pieces: Piece[] = [];
  for (const item of items) {
    const text = String(item.str ?? "");
    if (!text.trim() || !Array.isArray(item.transform) || item.transform.length < 6) continue;
    const size = Math.max(Math.abs(item.transform[3]) || Math.abs(Number(item.height) || 0), 1);
    const x = Number(item.transform[4]) || 0;
    const width = Number(item.width) || text.length * size * 0.5;
    pieces.push({ x, y: Number(item.transform[5]) || 0, end: x + width, size, text });
  }
  pieces.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: Piece[][] = [];
  for (const piece of pieces) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - piece.y) <= Math.max(line[0].size, piece.size) * 0.5) {
      line.push(piece);
    } else {
      lines.push([piece]);
    }
  }

  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let out = "";
    let previous: Piece | null = null;
    for (const piece of line) {
      if (previous) {
        const gap = piece.x - previous.end;
        const charWidth = Math.max(previous.size * 0.5, 1);
        if (gap > charWidth * 3) out += " | ";
        else if (gap > charWidth * 0.2 && !out.endsWith(" ") && !piece.text.startsWith(" ")) out += " ";
      }
      out += piece.text;
      previous = piece;
    }
    return out.replace(/[ \t]+/g, " ").trim();
  }).filter(Boolean).join("\n");
}

export function assessPageText(text: string): PageTextAssessment {
  const compact = text.replace(/\s+/g, "");
  const chars = compact.length;
  if (chars < MIN_TEXT_CHARS_PER_PAGE) return { chars, usable: false, reason: "sem_texto" };
  const odd = (compact.match(ODD_CHAR) || []).length;
  if (odd / chars > MAX_ODD_CHAR_RATIO) return { chars, usable: false, reason: "texto_ilegivel" };
  return { chars, usable: true, reason: "ok" };
}

export type PdfTextSummary = {
  usable: boolean;
  page_count: number;
  pages_without_text: number[];
  pages_illegible: number[];
  chars: number;
  reason: "ok" | "paginas_sem_texto" | "texto_grande_demais" | "sem_paginas";
};

// Junta as paginas num texto marcado por pagina e diz se ele pode ir no lugar do PDF.
export function summarizePdfText(pages: string[], maxChars: number): { text: string; summary: PdfTextSummary } {
  const withoutText: number[] = [];
  const illegible: number[] = [];
  pages.forEach((page, index) => {
    const assessment = assessPageText(page);
    if (assessment.reason === "sem_texto") withoutText.push(index + 1);
    if (assessment.reason === "texto_ilegivel") illegible.push(index + 1);
  });
  const text = pages.map((page, index) => `=== Pagina ${index + 1} ===\n${page}`).join("\n\n");
  let reason: PdfTextSummary["reason"] = "ok";
  if (pages.length === 0) reason = "sem_paginas";
  else if (withoutText.length > 0 || illegible.length > 0) reason = "paginas_sem_texto";
  else if (text.length > maxChars) reason = "texto_grande_demais";
  return {
    text,
    summary: {
      usable: reason === "ok",
      page_count: pages.length,
      pages_without_text: withoutText,
      pages_illegible: illegible,
      chars: text.length,
      reason,
    },
  };
}
