/**
 * Remove notas fiscais repetidas pela extração com IA antes de exibir no SUAP.
 * Mesma regra de supabase/functions/_shared/invoice_utils.ts: mesmo número vira uma nota só,
 * com o maior valor (o bruto); entrada sem número com valor de nota já listada é descartada.
 */
(function (root) {
  const clean = (value) => {
    if (value === null || value === undefined) return '';
    const text = String(value).replace(/\s+/g, ' ').trim();
    const lower = text.toLowerCase();
    return ['-', 'null', 'undefined', 'nao extraido'].includes(lower) ? '' : text;
  };
  const numberKey = (numero) => {
    const text = clean(numero);
    if (!text) return '';
    const digits = text.replace(/\D/g, '');
    if (digits) return digits.replace(/^0+(?=\d)/, '');
    return text.toLowerCase().replace(/[^a-z0-9]/g, '');
  };
  const amountCents = (value) => {
    let text = clean(value).replace(/[^\d,.-]/g, '');
    if (!/\d/.test(text)) return null;
    const lastComma = text.lastIndexOf(',');
    const lastDot = text.lastIndexOf('.');
    if (lastComma > lastDot) text = text.replace(/\./g, '').replace(',', '.');
    else if (lastDot > lastComma && lastComma >= 0) text = text.replace(/,/g, '');
    else if (lastDot >= 0 && lastComma < 0 && (text.length - lastDot - 1 === 3 || text.split('.').length > 2)) text = text.replace(/\./g, '');
    const amount = Number(text);
    return Number.isFinite(amount) ? Math.round(amount * 100) : null;
  };

  function dedupeInvoices(list) {
    if (!Array.isArray(list)) return [];
    const groups = new Map();
    const order = [];
    const loose = [];
    list.forEach((raw) => {
      if (!raw || typeof raw !== 'object') return;
      const invoice = { ...raw, numero: clean(raw.numero), data_emissao: clean(raw.data_emissao), valor: clean(raw.valor) };
      if (!invoice.numero && !invoice.data_emissao && !invoice.valor) return;
      const key = numberKey(invoice.numero);
      if (!key) { loose.push(invoice); return; }
      const cents = amountCents(invoice.valor);
      const group = groups.get(key);
      if (!group) {
        groups.set(key, { invoice, amounts: new Set(cents === null ? [] : [cents]), best: cents });
        order.push({ key });
        return;
      }
      if (!group.invoice.data_emissao && invoice.data_emissao) group.invoice.data_emissao = invoice.data_emissao;
      if (!group.invoice.chave_acesso && invoice.chave_acesso) group.invoice.chave_acesso = invoice.chave_acesso;
      if (cents !== null) {
        group.amounts.add(cents);
        if (group.best === null || cents > group.best) { group.best = cents; group.invoice.valor = invoice.valor; }
      } else if (!group.invoice.valor && invoice.valor) group.invoice.valor = invoice.valor;
    });
    const amounts = new Set();
    const dates = new Set();
    groups.forEach((group) => {
      group.amounts.forEach((amount) => amounts.add(amount));
      if (group.invoice.data_emissao) dates.add(group.invoice.data_emissao);
    });
    const seen = new Set();
    loose.forEach((invoice) => {
      const cents = amountCents(invoice.valor);
      if (cents !== null && amounts.has(cents)) return;
      if (cents === null && groups.size > 0 && (!invoice.data_emissao || dates.has(invoice.data_emissao))) return;
      const key = `${cents ?? invoice.valor.toLowerCase()}|${invoice.data_emissao}`;
      if (seen.has(key)) return;
      seen.add(key);
      order.push({ invoice });
    });
    return order.map((entry) => (entry.key ? groups.get(entry.key).invoice : entry.invoice));
  }

  root.SiagesInvoiceDedupe = { dedupeInvoices };
})(typeof globalThis !== 'undefined' ? globalThis : window);
