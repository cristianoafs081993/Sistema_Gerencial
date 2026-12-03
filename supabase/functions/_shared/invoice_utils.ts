export type InvoiceRecord = {
  numero: string | null;
  data_emissao: string | null;
  valor: string | null;
};

function cleanInvoiceValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const normalized = cleaned.toLowerCase();
  if (normalized === "-" || normalized === "null" || normalized === "undefined" || normalized === "nao extraido") {
    return null;
  }
  return cleaned;
}

export function normalizeInvoiceList(value: unknown): InvoiceRecord[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({
      numero: cleanInvoiceValue(item.numero),
      data_emissao: cleanInvoiceValue(item.data_emissao),
      valor: cleanInvoiceValue(item.valor),
    }))
    .filter((invoice) => Boolean(invoice.numero || invoice.data_emissao || invoice.valor));
}

/**
 * Chave do numero da nota: so os digitos, sem zeros a esquerda ("000.170.593.045" = "170593045").
 * Sem digitos, compara o texto em minusculas sem espacos nem pontuacao.
 */
export function invoiceNumberKey(numero: unknown): string | null {
  const text = cleanInvoiceValue(numero);
  if (!text) return null;
  const digits = text.replace(/\D/g, "");
  if (digits) return digits.replace(/^0+(?=\d)/, "");
  const alnum = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  return alnum || null;
}

/** Converte "17.851,40", "R$ 17851,40" ou "17851.40" em centavos. */
export function parseInvoiceAmountCents(value: unknown): number | null {
  const text = cleanInvoiceValue(value);
  if (!text) return null;
  let cleaned = text.replace(/[^\d,.-]/g, "");
  if (!/\d/.test(cleaned)) return null;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  if (lastComma > lastDot) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma && lastComma >= 0) {
    cleaned = cleaned.replace(/,/g, "");
  } else if (lastDot >= 0 && lastComma < 0) {
    // "17.851" (milhar) x "17851.40" (decimal): ponto seguido de 3 digitos no fim e milhar.
    const decimals = cleaned.length - lastDot - 1;
    if (decimals === 3 || cleaned.split(".").length > 2) cleaned = cleaned.replace(/\./g, "");
  }
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

export function formatInvoiceAmountCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const integer = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decimals = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${integer},${decimals}`;
}

export type InvoiceDedupeResult = {
  invoices: InvoiceRecord[];
  /** Valores menores descartados de uma mesma nota (em geral o liquido apos as retencoes), em centavos. */
  discardedNetAmounts: number[];
};

/**
 * Remove notas repetidas que a IA devolve:
 * - mesmo numero (ignorando pontuacao e zeros a esquerda) vira uma nota so; o valor fica o maior
 *   (o bruto da nota), porque o menor costuma ser o liquido depois das retencoes;
 * - entrada sem numero cujo valor ou data ja pertence a uma nota numerada e descartada;
 * - entradas sem numero iguais entre si viram uma so.
 */
export function dedupeInvoicesDetailed(list: InvoiceRecord[]): InvoiceDedupeResult {
  type Group = { invoice: InvoiceRecord; amounts: Set<number>; bestCents: number | null };
  const numbered = new Map<string, Group>();
  const order: Array<{ kind: "numbered"; key: string } | { kind: "loose"; invoice: InvoiceRecord }> = [];
  const loose: InvoiceRecord[] = [];

  for (const raw of list) {
    const invoice: InvoiceRecord = {
      numero: cleanInvoiceValue(raw?.numero),
      data_emissao: cleanInvoiceValue(raw?.data_emissao),
      valor: cleanInvoiceValue(raw?.valor),
    };
    if (!invoice.numero && !invoice.data_emissao && !invoice.valor) continue;
    const key = invoiceNumberKey(invoice.numero);
    if (!key) {
      loose.push(invoice);
      continue;
    }
    const cents = parseInvoiceAmountCents(invoice.valor);
    const group = numbered.get(key);
    if (!group) {
      numbered.set(key, { invoice: { ...invoice }, amounts: new Set(cents === null ? [] : [cents]), bestCents: cents });
      order.push({ kind: "numbered", key });
      continue;
    }
    if (!group.invoice.data_emissao && invoice.data_emissao) group.invoice.data_emissao = invoice.data_emissao;
    if (cents !== null) {
      group.amounts.add(cents);
      if (group.bestCents === null || cents > group.bestCents) {
        group.bestCents = cents;
        group.invoice.valor = invoice.valor;
      }
    } else if (!group.invoice.valor && invoice.valor) {
      group.invoice.valor = invoice.valor;
    }
  }

  const numberedAmounts = new Set<number>();
  const numberedDates = new Set<string>();
  const discardedNetAmounts: number[] = [];
  for (const group of numbered.values()) {
    group.amounts.forEach((amount) => numberedAmounts.add(amount));
    if (group.invoice.data_emissao) numberedDates.add(group.invoice.data_emissao);
    group.amounts.forEach((amount) => {
      if (group.bestCents !== null && amount < group.bestCents) discardedNetAmounts.push(amount);
    });
  }

  const seenLoose = new Set<string>();
  for (const invoice of loose) {
    const cents = parseInvoiceAmountCents(invoice.valor);
    if (cents !== null && numberedAmounts.has(cents)) continue;
    if (cents === null && numbered.size > 0 && (!invoice.data_emissao || numberedDates.has(invoice.data_emissao))) continue;
    const key = `${cents ?? (invoice.valor || "").toLowerCase()}|${invoice.data_emissao || ""}`;
    if (seenLoose.has(key)) continue;
    seenLoose.add(key);
    order.push({ kind: "loose", invoice });
  }

  return {
    invoices: order.map((entry) => entry.kind === "numbered" ? numbered.get(entry.key)!.invoice : entry.invoice),
    discardedNetAmounts,
  };
}

export function dedupeInvoices(list: InvoiceRecord[]): InvoiceRecord[] {
  return dedupeInvoicesDetailed(list).invoices;
}

export function mergeInvoiceLists(existing: InvoiceRecord[], incoming: InvoiceRecord[]): InvoiceRecord[] {
  return dedupeInvoices([...existing, ...incoming]);
}

/**
 * Se o "valor total" extraido e justamente o liquido que foi descartado de uma nota repetida,
 * devolve a soma dos valores brutos das notas. Caso contrario, mantem o valor recebido.
 */
export function reconcileGrossValue(valNf: string | null, rawInvoices: InvoiceRecord[]): string | null {
  const { invoices, discardedNetAmounts } = dedupeInvoicesDetailed(rawInvoices);
  const valNfCents = parseInvoiceAmountCents(valNf);
  if (valNfCents === null || !discardedNetAmounts.includes(valNfCents)) return valNf;
  const amounts = invoices.map((invoice) => parseInvoiceAmountCents(invoice.valor));
  if (!amounts.length || amounts.some((amount) => amount === null)) return valNf;
  return formatInvoiceAmountCents((amounts as number[]).reduce((sum, amount) => sum + amount, 0));
}
