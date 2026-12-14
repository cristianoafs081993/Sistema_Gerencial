// Acha, pelo texto de cada pagina, a nota fiscal de um processo de pagamento a empresa,
// para mandar a IA so a nota (e o pouco que falta dela) em vez do processo inteiro.
// Sem dependencias, para poder ser testado sem Deno e sem pdfjs.
import { assessPageText } from "./pdf_text_quality.ts";

export type InvoiceSelection = {
  confident: boolean;
  reason:
    | "ok"
    | "processo_de_bolsa"
    | "nota_nao_encontrada"
    | "nota_sem_texto"
    | "paginas_demais";
  invoice_pages: number[];
  extra_pages: number[];
  text: string;
};

// Mais paginas de nota que isso sugere que a busca pegou o que nao devia: vai o processo inteiro.
export const MAX_INVOICE_PAGES = 10;
const MAX_BANK_PAGES = 2;
const MAX_RETENTION_PAGES = 2;
const MAX_EXTRA_LINES = 20;
// Pontos minimos para uma pagina contar como nota fiscal.
const MIN_INVOICE_SCORE = 5;

export function normalizeForSearch(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const INVOICE_MARKERS: Array<[RegExp, number]> = [
  [/\bdanfe\b/, 3],
  [/documento auxiliar da nota fiscal/, 3],
  [/\bnfs-?e\b/, 3],
  [/nota fiscal (eletronica )?de servicos?/, 3],
  [/nota fiscal eletronica/, 2],
  [/chave de acesso/, 2],
  [/codigo de verificacao/, 2],
  [/prestador (de|dos) servicos?/, 2],
  [/tomador (de|dos) servicos?/, 2],
  [/discriminacao (dos|de) servicos?/, 2],
  [/valor (total|liquido) da nota/, 2],
  [/base de calculo/, 1],
  [/\bemitente\b/, 1],
  [/\bdestinatario\b/, 1],
  [/data (de|da) emissao/, 1],
  [/natureza da operacao/, 1],
];
// Chave da NF-e: 44 digitos, as vezes em grupos de 4.
const NFE_KEY = /(?:\d[\s.]?){44}/;
// Paginas que so citam a nota (ateste, despacho, requerimento) nao sao a nota.
const CITATION_MARKERS = [/\batesto\b/, /\bdespacho\b/, /\bencaminh/, /\bautorizo\b/, /\brequer/];

export function scoreInvoicePage(text: string) {
  const t = normalizeForSearch(text);
  let score = 0;
  let distinct = 0;
  for (const [pattern, points] of INVOICE_MARKERS) {
    if (pattern.test(t)) {
      score += points;
      distinct += 1;
    }
  }
  if (NFE_KEY.test(t)) {
    score += 3;
    distinct += 1;
  }
  for (const pattern of CITATION_MARKERS) if (pattern.test(t)) score -= 2;
  return { score, distinct };
}

export function isInvoicePage(text: string) {
  const { score, distinct } = scoreInvoicePage(text);
  return score >= MIN_INVOICE_SCORE && distinct >= 2;
}

// Processo de bolsa ou auxilio a estudante: nunca corta, vai o processo inteiro.
const SCHOLARSHIP = /\bbolsas?\b|\bbolsistas?\b|auxilio estudantil|assistencia estudantil|\bmonitoria\b|\bpafe\b|apoio a formacao estudantil/;

export function looksLikeScholarshipProcess(pages: string[]) {
  return pages.slice(0, 2).some((page) => SCHOLARSHIP.test(normalizeForSearch(page)));
}

export function hasBankData(text: string) {
  const t = normalizeForSearch(text);
  if (/dados bancarios/.test(t)) return true;
  return /\bbanco\b/.test(t) && /\bag(encia|\.)/.test(t) && /\bconta\b|\bc\/c\b/.test(t);
}

const TAX_NAMES = [/\bir(rf|pj)?\b/, /\bcsll\b/, /\bpis\b/, /\bcofins\b/, /\binss\b/, /\biss(qn)?\b/];

export function hasRetentionData(text: string) {
  const t = normalizeForSearch(text);
  const taxes = TAX_NAMES.filter((pattern) => pattern.test(t)).length;
  return /\breten/.test(t) && taxes >= 2;
}

// Linhas soltas de outras paginas que a IA tambem precisa: empenho e contrato.
const EXTRA_LINE = /\b\d{4}\s*ne\s*\d{3,6}\b|\bnota de empenho\b|\bcontrato\s*(n[º°o.]|numero)/;

function pick(pages: string[], usable: boolean[], skip: Set<number>, test: (page: string) => boolean, max: number) {
  const found: number[] = [];
  for (let index = 0; index < pages.length && found.length < max; index += 1) {
    if (skip.has(index) || !usable[index]) continue;
    if (test(pages[index])) found.push(index);
  }
  return found;
}

// Capa, dados bancarios e retencoes que faltam no que ja vai, mais as linhas soltas com empenho ou contrato.
// Devolve os indices (base 0) das paginas extras e o bloco de linhas soltas.
function buildSupportText(pages: string[], usable: boolean[], taken: Set<number>, alreadySent: string) {
  const extra = new Set<number>();
  if (usable[0] && !taken.has(0)) extra.add(0);
  if (!hasBankData(alreadySent)) {
    for (const index of pick(pages, usable, new Set([...taken, ...extra]), hasBankData, MAX_BANK_PAGES)) extra.add(index);
  }
  if (!hasRetentionData(alreadySent)) {
    for (const index of pick(pages, usable, new Set([...taken, ...extra]), hasRetentionData, MAX_RETENTION_PAGES)) extra.add(index);
  }
  const chosen = new Set([...taken, ...extra]);
  const lines: string[] = [];
  const seen = new Set<string>();
  pages.forEach((page, index) => {
    if (chosen.has(index) || !usable[index]) return;
    for (const line of page.split("\n")) {
      const clean = line.trim();
      const key = normalizeForSearch(clean);
      if (!clean || seen.has(key) || lines.length >= MAX_EXTRA_LINES) continue;
      if (EXTRA_LINE.test(key)) {
        seen.add(key);
        lines.push(`(pagina ${index + 1}) ${clean.slice(0, 300)}`);
      }
    }
  });
  return {
    pages: [...extra].sort((a, b) => a - b),
    lines: lines.length > 0 ? `=== Linhas de outras paginas com empenho ou contrato ===\n${lines.join("\n")}` : "",
  };
}

export function selectInvoiceText(pages: string[]): InvoiceSelection {
  const empty = (reason: InvoiceSelection["reason"]): InvoiceSelection => ({
    confident: false,
    reason,
    invoice_pages: [],
    extra_pages: [],
    text: "",
  });
  if (looksLikeScholarshipProcess(pages)) return empty("processo_de_bolsa");

  const usable = pages.map((page) => assessPageText(page).usable);
  const invoice = new Set<number>();
  pages.forEach((page, index) => {
    if (isInvoicePage(page)) invoice.add(index);
  });
  if (invoice.size === 0) return empty("nota_nao_encontrada");
  // DANFE de mais de uma folha: a folha seguinte entra se ainda tiver cara de nota.
  for (const index of [...invoice]) {
    const next = index + 1;
    if (next < pages.length && !invoice.has(next) && scoreInvoicePage(pages[next]).score >= 3) invoice.add(next);
  }
  if (invoice.size > MAX_INVOICE_PAGES) return empty("paginas_demais");
  const invoicePages = [...invoice].sort((a, b) => a - b);
  if (invoicePages.some((index) => !usable[index])) return empty("nota_sem_texto");

  const invoiceText = invoicePages.map((index) => pages[index]).join("\n");
  const support = buildSupportText(pages, usable, new Set(invoice), invoiceText);
  const blocks = [...invoice, ...support.pages].sort((a, b) => a - b)
    .map((index) => `=== Pagina ${index + 1} ===\n${pages[index]}`);
  if (support.lines) blocks.push(support.lines);

  return {
    confident: true,
    reason: "ok",
    invoice_pages: invoicePages.map((index) => index + 1),
    extra_pages: support.pages.map((index) => index + 1),
    text: blocks.join("\n\n"),
  };
}

// Nota escaneada: pagamento a empresa em que a nota nao tem texto (imagem). Vai a IA um PDF so com as paginas
// sem texto, junto com o texto da capa, dos dados bancarios, das retencoes e das linhas de empenho ou contrato.
export const MAX_SCANNED_INVOICE_PAGES = 10;
// Sinal, nas paginas com texto, de que o processo paga uma nota, fatura ou instrumento de cobranca.
const PAYMENT_SIGNAL = /nota fiscal|\bnfs?-?e\b|\bdanfe\b|\bfaturas?\b|instrumento de cobranca|\bnf\s*(n[º°o.]|\d)/;

export type ScannedInvoiceSelection = {
  ok: boolean;
  reason: "ok" | "processo_de_bolsa" | "sem_paginas_escaneadas" | "escaneadas_demais" | "sem_sinal_de_nota";
  scan_pages: number[];
  context_pages: number[];
  context: string;
};

export function selectScannedInvoicePages(pages: string[]): ScannedInvoiceSelection {
  const none = (reason: ScannedInvoiceSelection["reason"]): ScannedInvoiceSelection => ({
    ok: false,
    reason,
    scan_pages: [],
    context_pages: [],
    context: "",
  });
  if (looksLikeScholarshipProcess(pages)) return none("processo_de_bolsa");
  const usable = pages.map((page) => assessPageText(page).usable);
  const scanned = pages.map((_, index) => index).filter((index) => !usable[index]);
  if (scanned.length === 0) return none("sem_paginas_escaneadas");
  if (scanned.length > MAX_SCANNED_INVOICE_PAGES) return none("escaneadas_demais");
  const readable = pages.filter((_, index) => usable[index]).map(normalizeForSearch).join("\n");
  if (!PAYMENT_SIGNAL.test(readable)) return none("sem_sinal_de_nota");

  const support = buildSupportText(pages, usable, new Set(scanned), "");
  const blocks = support.pages.map((index) => `=== Pagina ${index + 1} ===\n${pages[index]}`);
  if (support.lines) blocks.push(support.lines);
  return {
    ok: true,
    reason: "ok",
    scan_pages: scanned.map((index) => index + 1),
    context_pages: support.pages.map((index) => index + 1),
    context: blocks.join("\n\n"),
  };
}
