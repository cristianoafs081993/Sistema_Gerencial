// Busca da paleta Ctrl+K: nomes sem acento e CPF/CNPJ com ou sem máscara.

const COMBINING_MARKS = /[̀-ͯ]/g;

/** Minúsculas, sem acentos e com espaços simples (ex.: "Associação  Ltda" -> "associacao ltda"). */
export function normalizeSearchText(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function onlyDigits(value?: string | null): string {
  return String(value ?? '').replace(/\D/g, '');
}

/**
 * Indica se a consulta parece um CPF/CNPJ (completo ou parcial): só dígitos e separadores
 * de máscara (. / - espaço e os asteriscos que o SIAFI usa para esconder parte do CPF).
 */
export function looksLikeDocumentQuery(query: string, minDigits = 4): boolean {
  const raw = query.trim();
  return /^[\d.\-/\s*]+$/.test(raw) && onlyDigits(raw).length >= minDigits;
}

/** Todas as palavras da consulta aparecem no texto, ignorando acentos e maiúsculas. */
export function matchesAllWords(text: string | null | undefined, query: string): boolean {
  const words = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!words.length) return false;
  const haystack = normalizeSearchText(text);
  return words.every((word) => haystack.includes(word));
}

/**
 * Pontua a coincidência entre o nome (favorecido/fornecedor) e a consulta, sem acentos.
 * Começo do nome vale mais; todas as palavras em qualquer ordem vem logo depois.
 */
export function scoreNameMatch(name: string | null | undefined, query: string): number {
  const text = normalizeSearchText(name);
  const q = normalizeSearchText(query);
  if (!text || !q) return 0;
  if (text.startsWith(q)) return 5000;
  const words = q.split(' ').filter(Boolean);
  if (words.length > 1 && words.every((word) => text.includes(word))) return 4000;
  if (text.includes(q)) return 3000;
  return 0;
}

/**
 * Pontua a coincidência entre o CPF/CNPJ guardado (com ou sem máscara) e os dígitos digitados.
 * Documento completo igual vale `full`; trecho com pelo menos `minDigits` dígitos vale `partial`.
 */
export function scoreDocumentMatch(
  document: string | null | undefined,
  query: string,
  { minDigits, full, partial }: { minDigits: number; full: number; partial: number },
): number {
  const doc = onlyDigits(document);
  const digits = onlyDigits(query);
  if (!doc || digits.length < minDigits) return 0;
  if ((digits.length === 11 || digits.length === 14) && doc === digits) return full;
  return doc.includes(digits) ? partial : 0;
}

/**
 * Trecho do texto a destacar para a consulta: primeiro sem acentos/maiúsculas; se não houver,
 * pelos dígitos, atravessando a máscara (ex.: "07805649" destaca "07.805.649" em "07.805.649/0001-29").
 */
export function findHighlightRange(text: string, query: string): [number, number] | null {
  const clean = query.trim();
  if (!text || !clean) return null;

  // Mapa de cada caractere normalizado para a posição no texto original.
  let normalized = '';
  const normalizedToOriginal: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const piece = text[index].normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();
    for (const char of piece) {
      normalized += char;
      normalizedToOriginal.push(index);
    }
  }
  const normalizedQuery = clean.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();
  const textIndex = normalizedQuery ? normalized.indexOf(normalizedQuery) : -1;
  if (textIndex !== -1) {
    const start = normalizedToOriginal[textIndex];
    const end = normalizedToOriginal[textIndex + normalizedQuery.length - 1] + 1;
    return [start, end];
  }

  const queryDigits = onlyDigits(clean);
  if (queryDigits.length < 2) return null;
  let textDigits = '';
  const digitToOriginal: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (/\d/.test(text[index])) {
      textDigits += text[index];
      digitToOriginal.push(index);
    }
  }
  const digitIndex = textDigits.indexOf(queryDigits);
  if (digitIndex === -1) return null;
  const start = digitToOriginal[digitIndex];
  const end = digitToOriginal[digitIndex + queryDigits.length - 1] + 1;
  // Só atravessa separadores de máscara, nunca palavras entre números distantes.
  return /^[\d.\-/\s*]+$/.test(text.slice(start, end)) ? [start, end] : null;
}

export type CondhConsulta =
  | { kind: 'favorecido'; value: string }
  | { kind: 'numero'; value: string }
  | { kind: 'numero-parcial'; value: string }
  | { kind: 'numero-ou-documento'; value: string }
  | { kind: 'documento-parcial'; value: string }
  | { kind: 'nome'; value: string; words: string[] };

/**
 * Interpreta o que vem depois de `condh`:
 * - CPF/CNPJ completo (11 ou 14 dígitos), com ou sem máscara;
 * - número da RP/NP (2026NP000085) ou só o final numérico (82);
 * - 5 a 10 dígitos sem máscara: final da RP/NP ou trecho do CPF/CNPJ;
 * - trecho de CPF/CNPJ com máscara (07.805.649 ou ***.123.456-**);
 * - nome do favorecido (pelo menos 3 letras), sem acentos e em qualquer ordem.
 */
export function parseCondhConsulta(input: string): CondhConsulta | null {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const digits = onlyDigits(raw);

  if (/^[\d.\-/\s]+$/.test(raw) && /^(?:\d{11}|\d{14})$/.test(digits)) {
    return { kind: 'favorecido', value: digits };
  }

  const numero = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{4,}(?:NP|RP)\d+$/.test(numero)) {
    return { kind: 'numero', value: numero };
  }

  if (/^\d+$/.test(raw)) {
    return digits.length >= 5 ? { kind: 'numero-ou-documento', value: digits } : { kind: 'numero-parcial', value: digits };
  }

  if (/^[\d.\-/\s*]+$/.test(raw) && digits.length >= 5) {
    return { kind: 'documento-parcial', value: digits };
  }

  const words = normalizeSearchText(raw)
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (words.join('').replace(/[^a-z]/g, '').length >= 3) {
    return { kind: 'nome', value: words.join(' '), words };
  }

  return null;
}
