/** Número do pregão digitado em duas partes (número e ano), para não confundir "14/2026" com "142026". */

export type NumeroPregao = { numero: string; ano: string };

/** Entende o que a pessoa digita ou cola no campo do número: "90006", "90006/2026", "Pregão nº 14/2026". */
export function lerNumeroPregao(texto: string): { numero: string; ano: string | null } {
  const completo = texto.match(/(\d{1,5})\s*[/-]\s*(\d{4})(?!\d)/);
  if (completo) return { numero: completo[1], ano: completo[2] };
  return { numero: texto.replace(/\D/g, '').slice(0, 5), ano: null };
}

export function formatarNumeroPregao(numero: string | number | null | undefined, ano: string | number) {
  const digitos = String(numero ?? '').replace(/\D/g, '');
  return `${digitos ? digitos.padStart(5, '0') : '—'}/${ano}`;
}

export function numeroPregaoValido({ numero, ano }: NumeroPregao) {
  return Number(numero) > 0 && /^20\d{2}$/.test(ano);
}

/**
 * Formas em que o mesmo pregão pode estar gravado: com ou sem zeros à esquerda e com ou sem o 90000 que o
 * Compras.gov soma nas compras da Lei 14.133 (90014 e 14). A primeira lista é o número como digitado.
 */
export function variantesNumeroPregao(numero: string) {
  const n = Number(numero);
  const formas = (valor: number) => Array.from(new Set([String(valor), String(valor).padStart(5, '0')]));
  const outro = n > 90000 ? n - 90000 : n < 10000 ? n + 90000 : null;
  return { exatas: formas(n), equivalentes: outro ? formas(outro) : [] };
}
