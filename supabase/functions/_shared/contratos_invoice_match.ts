// Casa o processo de pagamento com o instrumento de cobranca (nota) lancado pelo fiscal no Contratos.gov.br
// (tabela contratos_api_faturas, gravada pela sync-contratos-comprasnet). Quando casa, fornecedor, nota,
// valor bruto, empenho e contrato vem do Contratos, e a IA fica so com dados bancarios e retencoes.
// As funcoes de regra sao puras (testadas sem Deno); so loadFaturaCandidates fala com o banco.
import {
  formatInvoiceAmountCents,
  invoiceNumberKey,
  parseInvoiceAmountCents,
  type InvoiceRecord,
} from "./invoice_utils.ts";

export type FaturaCandidate = {
  id: string;
  api_fatura_id: number | null;
  api_contrato_id?: number | null;
  contrato_api_id: string;
  numero_instrumento_cobranca: string | null;
  tipo_instrumento_cobranca: string | null;
  processo: string | null;
  chave_nfe: string | null;
  valor_bruto: number | string | null;
  valor_liquido: number | string | null;
  data_emissao: string | null;
  data_vencimento: string | null;
  data_ateste: string | null;
  situacao: string | null;
  optante_simples: string | null;
  valor_inss: string | number | null;
  nota_cancelada: string | null;
  dados_empenho: unknown;
  dados_referencia: unknown;
  contrato_numero: string | null;
  fornecedor_documento: string | null;
  fornecedor_nome: string | null;
};

export type FaturaSignals = {
  chave: boolean;
  numero: boolean;
  valor: boolean;
  data: boolean;
  processo: boolean;
};

export type ContratosMatch = {
  status: "matched" | "none" | "ambiguous";
  // chave_nfe | numero_e_valor | numero_data_e_processo | valor_e_data (so com um candidato) | sem_cnpj_no_texto | ...
  rule: string;
  faturas: FaturaCandidate[];
  candidates: number;
};

export type ContratosDivergencia = {
  campo: "cpf_cnpj" | "valor" | "notas" | "inss" | "optante_simples";
  contratos: string;
  ia: string;
};

// Payload no mesmo formato do extrator (subconjunto que o Contratos traz).
export type ContratosPayloadFields = {
  beneficiario: string | null;
  cpf_cnpj: string | null;
  val_nf: string | null;
  contrato_numero: string | null;
  notas_fiscais: InvoiceRecord[];
  empenhos: string[];
  inss: string | null;
  optante_simples_nacional: boolean | null;
};

// O que fica gravado em dados_completos.contratos_instrumento_cobranca.
export type ContratosBlock = {
  fonte: "contratos.gov.br";
  regra: string;
  casado_em: string;
  fatura_ids: string[];
  api_fatura_ids: Array<number | null>;
  api_contrato_ids?: Array<number | null>;
  fornecedor: string | null;
  cpf_cnpj: string | null;
  contrato_numero: string | null;
  notas_fiscais: InvoiceRecord[];
  val_nf: string | null;
  valor_liquido: string | null;
  empenhos: string[];
  competencias: string[];
  processo_informado: string[];
  situacoes: string[];
  data_vencimento: string | null;
  data_ateste: string | null;
  inss: string | null;
  optante_simples_nacional: boolean | null;
  // Notas cujo numero lancado no Contratos nao bate com a chave de acesso (vale o da chave).
  numeros_corrigidos_pela_chave: Array<{ lancado: string | null; chave: string }>;
  divergencias: ContratosDivergencia[];
};

const CANCELLED_SITUATIONS = new Set(["siafi cancelado", "cancelado", "cancelada"]);
// Notas lancadas ha mais tempo que isso nao entram na busca.
export const FATURA_LOOKBACK_DAYS = 400;
// Mais candidatos confirmados que isso indica que o texto casou com o historico do contrato, nao com um pagamento.
const MAX_MATCHED_FATURAS = 6;

export function digitsOf(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

function isValidCnpj(digits: string) {
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (length: number) => {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, weight, index) => acc + Number(digits[index]) * weight, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return calc(12) === Number(digits[12]) && calc(13) === Number(digits[13]);
}

export function formatCnpj(digits: string) {
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

/** CNPJs validos citados no texto, ja no formato do Contratos (12.345.678/0001-90). */
export function findCnpjsInText(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\s?\/?\s?\d{4}\s?-?\s?\d{2}(?!\d)/g)) {
    const digits = digitsOf(match[0]);
    if (isValidCnpj(digits)) found.add(formatCnpj(digits));
  }
  return [...found];
}

/** Chaves de acesso de NF-e (44 digitos, com ou sem espacos entre os grupos de 4). */
export function findNfeKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const match of text.matchAll(/(?<!\d)\d{4}(?:[ .]?\d{4}){10}(?!\d)/g)) {
    const digits = digitsOf(match[0]);
    if (digits.length === 44) keys.add(digits);
  }
  return keys;
}

/** Numeros soltos do texto, so digitos e sem zeros a esquerda ("Nº 000.007.637" vira "7637"). */
export function numberTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  const add = (raw: string) => {
    const key = digitsOf(raw).replace(/^0+(?=\d)/, "");
    if (key) tokens.add(key);
  };
  for (const match of text.matchAll(/\d[\d./-]*\d|\d/g)) {
    add(match[0]);
    // "7637/1" (numero/serie) e "7637-A": a parte antes da barra tambem conta.
    for (const part of match[0].split(/[/-]/)) add(part);
  }
  return tokens;
}

function amountVariants(cents: number) {
  const br = formatInvoiceAmountCents(cents); // 1.105,00
  return [br, br.replace(/\./g, "")]; // 1105,00
}

export function textHasAmount(text: string, value: unknown): boolean {
  const cents = parseInvoiceAmountCents(value);
  if (cents === null || cents <= 0) return false;
  return amountVariants(cents).some((variant) => {
    const escaped = variant.replace(/[.,]/g, (char) => `\\${char}`);
    return new RegExp(`(?<![\\d.,])${escaped}(?![\\d])`).test(text);
  });
}

export function textHasDate(text: string, isoDate: string | null): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate ?? ""));
  if (!match) return false;
  const [, year, month, day] = match;
  return new RegExp(`(?<!\\d)(?:${day}[/.-]${month}[/.-]${year}|${year}-${month}-${day})(?!\\d)`).test(text);
}

export function sameProcessNumber(a: unknown, b: unknown): boolean {
  const left = digitsOf(a);
  return left.length >= 15 && left === digitsOf(b);
}

function isCancelled(fatura: FaturaCandidate) {
  return String(fatura.nota_cancelada ?? "").trim().toLowerCase() === "sim"
    || CANCELLED_SITUATIONS.has(String(fatura.situacao ?? "").trim().toLowerCase());
}

export function faturaNumberKey(fatura: FaturaCandidate): string | null {
  const key = invoiceNumberKey(fatura.numero_instrumento_cobranca);
  return key && /^\d+$/.test(key) ? key : null;
}

export function signalsFor(fatura: FaturaCandidate, text: string, tokens: Set<string>, nfeKeys: Set<string>, processoNumero: string | null): FaturaSignals {
  const chave = digitsOf(fatura.chave_nfe);
  // O numero lancado pelo fiscal ou o da chave de acesso. Numero de um digito casa com qualquer coisa: nao vale.
  const numberKeys = [faturaNumberKey(fatura), invoiceNumberFromKey(fatura.chave_nfe)]
    .filter((key): key is string => Boolean(key && key.length >= 2));
  return {
    chave: chave.length === 44 && nfeKeys.has(chave),
    numero: numberKeys.some((key) => tokens.has(key)),
    valor: textHasAmount(text, fatura.valor_bruto),
    data: textHasDate(text, fatura.data_emissao),
    processo: sameProcessNumber(fatura.processo, processoNumero),
  };
}

// Forte: chave da NF-e; ou numero da nota junto com o valor bruto; ou numero, data e o mesmo processo informado pelo fiscal.
// Numero e data sozinhos nao bastam: o fornecedor costuma emitir varias notas no mesmo dia, e um numero de 4 digitos
// aparece por acaso no texto (ate dentro de um valor, como 2.243,00). O processo sozinho tambem nao: as vezes e o
// processo da contratacao, igual em todas as notas do contrato.
function isStrong(signals: FaturaSignals) {
  if (signals.chave) return true;
  if (!signals.numero) return false;
  return signals.valor || (signals.data && signals.processo);
}

function strongRule(signals: FaturaSignals) {
  if (signals.chave) return "chave_nfe";
  return signals.valor ? "numero_e_valor" : "numero_data_e_processo";
}

/**
 * Escolhe as notas do Contratos que correspondem a este processo. Nao usa nada quando ha duvida:
 * dois fornecedores, o mesmo numero de nota duas vezes ou mais de um candidato so por valor e data.
 */
export function evaluateFaturaCandidates(
  candidates: FaturaCandidate[],
  text: string,
  processoNumero: string | null,
): ContratosMatch {
  const usable = candidates.filter((fatura) => !isCancelled(fatura));
  if (usable.length === 0) return { status: "none", rule: "sem_candidatos", faturas: [], candidates: candidates.length };

  const tokens = numberTokens(text);
  const nfeKeys = findNfeKeys(text);
  const scored = usable.map((fatura) => ({ fatura, signals: signalsFor(fatura, text, tokens, nfeKeys, processoNumero) }));

  const strong = scored.filter(({ signals }) => isStrong(signals));
  if (strong.length > 0) {
    const suppliers = new Set(strong.map(({ fatura }) => digitsOf(fatura.fornecedor_documento)));
    if (suppliers.size > 1) return { status: "ambiguous", rule: "fornecedores_diferentes", faturas: [], candidates: usable.length };
    const numbers = strong.map(({ fatura }) => invoiceNumberKey(invoiceNumberOf(fatura)) ?? fatura.id);
    if (new Set(numbers).size !== numbers.length) return { status: "ambiguous", rule: "nota_repetida", faturas: [], candidates: usable.length };
    if (strong.length > MAX_MATCHED_FATURAS) return { status: "ambiguous", rule: "notas_demais", faturas: [], candidates: usable.length };
    const rules = uniq(strong.map(({ signals }) => strongRule(signals)));
    const rule = rules.length === 1 ? rules[0] : rules.join("+");
    return { status: "matched", rule, faturas: strong.map(({ fatura }) => fatura), candidates: usable.length };
  }

  // Sem numero da nota no texto (ex.: NFS-e nacional com numero longo): so vale se um unico candidato
  // tem valor e data no texto. Com mais de um, o numero do processo desempata.
  const weak = scored.filter(({ signals }) => signals.valor && signals.data);
  if (weak.length === 1) return { status: "matched", rule: "valor_e_data", faturas: [weak[0].fatura], candidates: usable.length };
  if (weak.length > 1) {
    const byProcess = weak.filter(({ signals }) => signals.processo);
    if (byProcess.length === 1) {
      return { status: "matched", rule: "valor_data_e_processo", faturas: [byProcess[0].fatura], candidates: usable.length };
    }
    return { status: "ambiguous", rule: "valor_e_data_repetidos", faturas: [], candidates: usable.length };
  }
  return { status: "none", rule: "nada_confirmado_no_texto", faturas: [], candidates: usable.length };
}

function isoToBr(value: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")) : [];
}

function sumCents(values: unknown[]): number | null {
  let total = 0;
  let any = false;
  for (const value of values) {
    const cents = parseInvoiceAmountCents(value);
    if (cents === null) continue;
    total += cents;
    any = true;
  }
  return any ? total : null;
}

function parseSimples(value: unknown): boolean | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (text === "sim") return true;
  if (text === "nao" || text === "não") return false;
  return null;
}

function uniq(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean))];
}

/**
 * Numero da nota tirado da chave de acesso (NF-e/NFC-e: posicoes 26 a 34). O fiscal as vezes digita o numero errado
 * no Contratos; a chave e conferida pela Receita. Sem chave valida, fica o numero lancado.
 */
export function invoiceNumberFromKey(chave: unknown): string | null {
  const digits = digitsOf(chave);
  if (digits.length !== 44) return null;
  const model = digits.slice(20, 22);
  if (model !== "55" && model !== "65") return null;
  return digits.slice(25, 34).replace(/^0+(?=\d)/, "");
}

function invoiceNumberOf(fatura: FaturaCandidate) {
  const fromKey = invoiceNumberFromKey(fatura.chave_nfe);
  return fromKey ?? fatura.numero_instrumento_cobranca;
}

export function buildContratosFields(faturas: FaturaCandidate[]): ContratosPayloadFields {
  const first = faturas[0];
  const valCents = sumCents(faturas.map((fatura) => fatura.valor_bruto));
  const inssCents = sumCents(faturas.map((fatura) => fatura.valor_inss));
  const simples = uniq(faturas.map((fatura) => fatura.optante_simples)).map(parseSimples);
  return {
    beneficiario: first?.fornecedor_nome ?? null,
    cpf_cnpj: first?.fornecedor_documento ?? null,
    val_nf: valCents === null ? null : formatInvoiceAmountCents(valCents),
    contrato_numero: uniq(faturas.map((fatura) => fatura.contrato_numero)).join(", ") || null,
    notas_fiscais: faturas.map((fatura) => {
      const cents = parseInvoiceAmountCents(fatura.valor_bruto);
      return {
        numero: invoiceNumberOf(fatura),
        data_emissao: isoToBr(fatura.data_emissao),
        valor: cents === null ? null : formatInvoiceAmountCents(cents),
      };
    }),
    empenhos: uniq(faturas.flatMap((fatura) => asArray(fatura.dados_empenho).map((item) => String(item.numero_empenho ?? "")))),
    inss: inssCents && inssCents > 0 ? formatInvoiceAmountCents(inssCents) : null,
    optante_simples_nacional: simples.length === 1 ? simples[0] : null,
  };
}

export function buildContratosBlock(match: ContratosMatch, now = new Date()): ContratosBlock {
  const fields = buildContratosFields(match.faturas);
  const liquidoCents = sumCents(match.faturas.map((fatura) => fatura.valor_liquido));
  const competencias = uniq(match.faturas.flatMap((fatura) => asArray(fatura.dados_referencia).map((item) => {
    const mes = String(item.mesref ?? "").padStart(2, "0");
    const ano = String(item.anoref ?? "");
    return ano && mes !== "00" ? `${mes}/${ano}` : "";
  })));
  return {
    fonte: "contratos.gov.br",
    regra: match.rule,
    casado_em: now.toISOString(),
    fatura_ids: match.faturas.map((fatura) => fatura.id),
    api_fatura_ids: match.faturas.map((fatura) => fatura.api_fatura_id),
    api_contrato_ids: match.faturas.map((fatura) => fatura.api_contrato_id ?? null),
    fornecedor: fields.beneficiario,
    cpf_cnpj: fields.cpf_cnpj,
    contrato_numero: fields.contrato_numero,
    notas_fiscais: fields.notas_fiscais,
    val_nf: fields.val_nf,
    valor_liquido: liquidoCents === null ? null : formatInvoiceAmountCents(liquidoCents),
    empenhos: fields.empenhos,
    competencias,
    processo_informado: uniq(match.faturas.map((fatura) => fatura.processo)),
    situacoes: uniq(match.faturas.map((fatura) => fatura.situacao)),
    data_vencimento: isoToBr(match.faturas.map((fatura) => fatura.data_vencimento).filter(Boolean).sort()[0] ?? null),
    data_ateste: isoToBr(match.faturas.map((fatura) => fatura.data_ateste).filter(Boolean).sort().slice(-1)[0] ?? null),
    inss: fields.inss,
    optante_simples_nacional: fields.optante_simples_nacional,
    numeros_corrigidos_pela_chave: match.faturas.flatMap((fatura) => {
      const fromKey = invoiceNumberFromKey(fatura.chave_nfe);
      return fromKey && fromKey !== invoiceNumberKey(fatura.numero_instrumento_cobranca)
        ? [{ lancado: fatura.numero_instrumento_cobranca, chave: fromKey }]
        : [];
    }),
    divergencias: [],
  };
}

type AiFields = {
  beneficiario: string | null;
  cpf_cnpj: string | null;
  val_nf: string | null;
  contrato_numero: string | null;
  notas_fiscais: InvoiceRecord[];
  empenhos: string[];
  retencoes_tributarias: {
    optante_simples_nacional: boolean | null;
    inss: string | number | null;
    [key: string]: unknown;
  } | null;
};

function sameInvoiceNumber(a: string, b: string) {
  if (a === b) return true;
  // NFS-e nacional: a IA le o numero longo (municipio+ano+sequencial) e o fiscal lanca so o sequencial.
  const [longer, shorter] = a.length >= b.length ? [a, b] : [b, a];
  return longer.length >= 10 && shorter.length >= 2 && longer.endsWith(shorter);
}

/** Onde a IA leu diferente do Contratos. Campo que a IA nao achou nao conta como divergencia. */
export function findDivergences(ai: AiFields, block: ContratosBlock): ContratosDivergencia[] {
  const divergences: ContratosDivergencia[] = [];
  const aiCnpj = digitsOf(ai.cpf_cnpj);
  if (aiCnpj.length >= 11 && block.cpf_cnpj && aiCnpj !== digitsOf(block.cpf_cnpj)) {
    divergences.push({ campo: "cpf_cnpj", contratos: block.cpf_cnpj, ia: String(ai.cpf_cnpj) });
  }
  const aiValue = parseInvoiceAmountCents(ai.val_nf);
  const apiValue = parseInvoiceAmountCents(block.val_nf);
  if (aiValue !== null && apiValue !== null && Math.abs(aiValue - apiValue) > 1) {
    divergences.push({ campo: "valor", contratos: String(block.val_nf), ia: formatInvoiceAmountCents(aiValue) });
  }
  const aiNumbers = uniq(ai.notas_fiscais.map((nota) => invoiceNumberKey(nota.numero)));
  const apiNumbers = uniq(block.notas_fiscais.map((nota) => invoiceNumberKey(nota.numero)));
  if (aiNumbers.length > 0 && apiNumbers.length > 0) {
    const missing = apiNumbers.filter((api) => !aiNumbers.some((aiNumber) => sameInvoiceNumber(api, aiNumber)));
    const extra = aiNumbers.filter((aiNumber) => !apiNumbers.some((api) => sameInvoiceNumber(api, aiNumber)));
    if (missing.length > 0 || extra.length > 0) {
      divergences.push({
        campo: "notas",
        contratos: block.notas_fiscais.map((nota) => nota.numero).filter(Boolean).join(", "),
        ia: ai.notas_fiscais.map((nota) => nota.numero).filter(Boolean).join(", "),
      });
    }
  }
  const aiInss = parseInvoiceAmountCents(ai.retencoes_tributarias?.inss);
  const apiInss = parseInvoiceAmountCents(block.inss);
  if (aiInss !== null && aiInss > 0 && apiInss !== null && Math.abs(aiInss - apiInss) > 1) {
    divergences.push({ campo: "inss", contratos: String(block.inss), ia: formatInvoiceAmountCents(aiInss) });
  }
  const aiSimples = ai.retencoes_tributarias?.optante_simples_nacional ?? null;
  if (aiSimples !== null && block.optante_simples_nacional !== null && aiSimples !== block.optante_simples_nacional) {
    divergences.push({
      campo: "optante_simples",
      contratos: block.optante_simples_nacional ? "Sim" : "Não",
      ia: aiSimples ? "Sim" : "Não",
    });
  }
  return divergences;
}

/**
 * Junta o resultado da IA com o Contratos: fornecedor, CNPJ, nota, valor bruto, contrato e empenhos
 * vem do Contratos; dados bancarios e retencoes vem da IA. INSS e Simples do Contratos so preenchem o
 * que a IA deixou vazio. As divergencias ficam no bloco, para o painel avisar.
 */
export function mergeWithContratos<T extends AiFields>(ai: T, block: ContratosBlock): { payload: T; block: ContratosBlock } {
  const divergencias = findDivergences(ai, block);
  const retencoes = ai.retencoes_tributarias
    ? { ...ai.retencoes_tributarias }
    : (block.inss || block.optante_simples_nacional !== null
      ? { optante_simples_nacional: null, iss: null, inss: null, ir: null, csll: null, cofins: null, pis_pasep: null }
      : null);
  if (retencoes) {
    if ((retencoes.inss === null || retencoes.inss === undefined || retencoes.inss === "") && block.inss) retencoes.inss = block.inss;
    if (retencoes.optante_simples_nacional === null || retencoes.optante_simples_nacional === undefined) {
      retencoes.optante_simples_nacional = block.optante_simples_nacional;
    }
  }
  return {
    payload: {
      ...ai,
      beneficiario: block.fornecedor ?? ai.beneficiario,
      cpf_cnpj: block.cpf_cnpj ?? ai.cpf_cnpj,
      val_nf: block.val_nf ?? ai.val_nf,
      contrato_numero: block.contrato_numero ?? ai.contrato_numero,
      notas_fiscais: block.notas_fiscais.length > 0 ? block.notas_fiscais : ai.notas_fiscais,
      empenhos: block.empenhos.length > 0 ? block.empenhos : ai.empenhos,
      retencoes_tributarias: retencoes as T["retencoes_tributarias"],
    },
    block: { ...block, divergencias },
  };
}

// Cliente minimo do supabase-js, para este arquivo nao depender do pacote (os testes rodam sem Deno).
// deno-lint-ignore no-explicit-any
type SupabaseLike = { from: (table: string) => any };

const FATURA_SELECT = [
  "id",
  "api_fatura_id",
  "contrato_api_id",
  "numero_instrumento_cobranca",
  "tipo_instrumento_cobranca",
  "processo",
  "chave_nfe",
  "valor_bruto",
  "valor_liquido",
  "data_emissao",
  "data_vencimento",
  "data_ateste",
  "situacao",
  "optante_simples:raw_data->>optante_simples",
  "valor_inss:raw_data->>valor_inss",
  "nota_cancelada:raw_data->>nota_cancelada",
  "dados_empenho:raw_data->dados_empenho",
  "dados_referencia:raw_data->dados_referencia",
].join(",");

type ContratoRow = { id: string; api_contrato_id?: number | null; numero: string | null; fornecedor_documento: string | null; fornecedor_nome: string | null };

function attachContract(rows: Record<string, unknown>[], contracts: Map<string, ContratoRow>): FaturaCandidate[] {
  return rows.flatMap((row) => {
    const contract = contracts.get(String(row.contrato_api_id));
    if (!contract) return [];
    return [{
      ...(row as unknown as FaturaCandidate),
      api_contrato_id: contract.api_contrato_id ?? null,
      contrato_numero: contract.numero,
      fornecedor_documento: contract.fornecedor_documento,
      fornecedor_nome: contract.fornecedor_nome,
    }];
  });
}

/** Notas recentes do Contratos dos fornecedores cujo CNPJ aparece no texto do processo. */
export async function loadFaturaCandidates(client: SupabaseLike, cnpjs: string[], now = new Date()): Promise<FaturaCandidate[]> {
  if (cnpjs.length === 0) return [];
  const { data: contracts, error: contractError } = await client
    .from("contratos_api")
    .select("id,api_contrato_id,numero,fornecedor_documento,fornecedor_nome")
    .in("fornecedor_documento", cnpjs.slice(0, 20))
    .limit(500);
  if (contractError) throw new Error(contractError.message);
  const contractMap = new Map<string, ContratoRow>((contracts ?? []).map((row: ContratoRow) => [String(row.id), row]));
  if (contractMap.size === 0) return [];

  const since = new Date(now.getTime() - FATURA_LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { data: faturas, error } = await client
    .from("contratos_api_faturas")
    .select(FATURA_SELECT)
    .in("contrato_api_id", [...contractMap.keys()])
    .gte("data_emissao", since)
    .order("data_emissao", { ascending: false })
    .limit(3000);
  if (error) throw new Error(error.message);
  return attachContract(faturas ?? [], contractMap);
}

/** Recarrega as notas ja casadas numa tentativa anterior do mesmo job. */
export async function loadFaturasByIds(client: SupabaseLike, ids: string[]): Promise<FaturaCandidate[]> {
  if (ids.length === 0) return [];
  const { data: faturas, error } = await client.from("contratos_api_faturas").select(FATURA_SELECT).in("id", ids);
  if (error) throw new Error(error.message);
  const contractIds = [...new Set((faturas ?? []).map((row: Record<string, unknown>) => String(row.contrato_api_id)))];
  const { data: contracts, error: contractError } = await client
    .from("contratos_api")
    .select("id,api_contrato_id,numero,fornecedor_documento,fornecedor_nome")
    .in("id", contractIds);
  if (contractError) throw new Error(contractError.message);
  const contractMap = new Map<string, ContratoRow>((contracts ?? []).map((row: ContratoRow) => [String(row.id), row]));
  return attachContract(faturas ?? [], contractMap);
}

/** Busca e escolhe. Sem CNPJ valido no texto, nem consulta o banco. */
export async function findContratosMatch(client: SupabaseLike, text: string, processoNumero: string | null): Promise<ContratosMatch> {
  const cnpjs = findCnpjsInText(text);
  if (cnpjs.length === 0) return { status: "none", rule: "sem_cnpj_no_texto", faturas: [], candidates: 0 };
  const candidates = await loadFaturaCandidates(client, cnpjs);
  return evaluateFaturaCandidates(candidates, text, processoNumero);
}
