(function (scope) {
  'use strict';
  if (scope.SiagesSiafiDeductionRules) return;

  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const digits = value => String(value ?? '').replace(/\D/g, '');
  const normalizeText = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // Alíquotas oficiais da IN RFB 1.234/2012 (9 códigos consolidados + 3 individuais usados por empresas públicas/economia mista).
  const DARF_RATES = Object.freeze({
    '6147': Object.freeze({ code: '6147', label: 'IR/CSLL/COFINS/PIS', ir: '1.20', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '5.85', split: false }),
    '9060': Object.freeze({ code: '9060', label: 'Combustíveis (produtor)', ir: '0.24', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '4.89', split: false }),
    '8739': Object.freeze({ code: '8739', label: 'Combustíveis (varejo)', ir: '0.24', csll: '1.00', cofins: '0.00', pis: '0.00', rate: '1.24', split: false }),
    '8767': Object.freeze({ code: '8767', label: 'IR/CSLL', ir: '1.20', csll: '1.00', cofins: '0.00', pis: '0.00', rate: '2.20', split: false }),
    '6175': Object.freeze({ code: '6175', label: 'Passagens/transporte', ir: '2.40', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '7.05', split: false }),
    '8850': Object.freeze({ code: '8850', label: 'Transporte internacional', ir: '2.40', csll: '1.00', cofins: '0.00', pis: '0.00', rate: '3.40', split: false }),
    '8863': Object.freeze({ code: '8863', label: 'CSLL/COFINS/PIS', ir: '0.00', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '4.65', split: false }),
    '6188': Object.freeze({ code: '6188', label: 'Seguros/bancos', ir: '2.40', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '7.05', split: false }),
    '6190': Object.freeze({ code: '6190', label: 'Serviços em geral', ir: '4.80', csll: '1.00', cofins: '3.00', pis: '0.65', rate: '9.45', split: false }),
    '6243': Object.freeze({ code: '6243', label: 'COFINS', ir: '0.00', csll: '0.00', cofins: '3.00', pis: '0.00', rate: '3.00', split: true }),
    '6228': Object.freeze({ code: '6228', label: 'CSLL', ir: '0.00', csll: '1.00', cofins: '0.00', pis: '0.00', rate: '1.00', split: true }),
    '6230': Object.freeze({ code: '6230', label: 'PIS/PASEP', ir: '0.00', csll: '0.00', cofins: '0.00', pis: '0.65', rate: '0.65', split: true }),
  });

  const SPLIT_FEDERAL_CODES = new Set(['6228', '6230', '6243']);
  const FEDERAL_SITUATIONS = new Set(['DDF055', 'DDF025']);
  const INSS_SITUATIONS = new Set(['DDF050', 'DDF021']);
  // Concessionárias cuja fatura exibe em "Total a pagar" o valor já líquido das retenções federais.
  const NET_INVOICE_SUPPLIERS = new Set(['08334385000135', '08324196000181']); // CAERN e COSERN
  // Inventário estático empacotado refere-se à UG 158366 (Currais Novos); demais campi só herdam concessionárias estaduais/nacionais.
  const STATIC_INVENTORY_CAMPUS_UASG = '158366';
  const LEARNED_PATTERNS_STORAGE_KEY = 'siages-deduction-patterns-v1';
  const STATEWIDE_SHARED_SUPPLIERS = new Set(['08334385000135', '08324196000181', '34028316002580']); // CAERN, COSERN, Correios
  const STATEWIDE_SHARED_ROOTS = new Set(['34028316']); // Raiz CNPJ dos Correios (qualquer filial)
  const MAX_LEARNED_SUPPLIERS_PER_CAMPUS = 250;

  // Tabela EFD-Reinf R-4020 (Natureza de Rendimento -> Código de Receita consolidado).
  const NATURE_TO_REVENUE = Object.freeze({
    '17001': '6147', '17002': '6147', '17003': '6147', '17004': '6147', '17005': '6147', '17006': '6147',
    '17007': '6147', '17008': '6147', '17009': '6147', '17010': '9060', '17011': '9060', '17012': '9060',
    '17013': '8739', '17014': '8739', '17015': '8739', '17016': '8739', '17017': '8767', '17018': '8767',
    '17019': '8767', '17020': '8767', '17021': '8767', '17022': '8767', '17023': '6175', '17024': '8850',
    '17025': '8863', '17026': '6188', '17027': '6188', '17028': '6190', '17029': '6190', '17030': '6190',
    '17031': '6190', '17032': '6190', '17033': '6190', '17034': '6190', '17035': '6190', '17036': '6190',
    '17037': '6190', '17038': '8863', '17040': '6147', '17041': '6190', '17042': '6190', '17043': '6147',
    '17046': '6147', '17047': '8767', '17049': '6190', '17050': '8863', '17099': '6190',
  });

  // Correções de erros de digitação pontuais registrados no inventário histórico.
  const NATURE_TYPO_FIXES = Object.freeze({ '1730': '17030' });

  function normalizeNatureCode(raw) {
    const num = digits(raw);
    if (!num) return '';
    return NATURE_TYPO_FIXES[num] || num;
  }

  function normalizeDarfCode(raw) {
    const text = clean(raw);
    const four = digits(text);
    if (four.length === 4) return four;
    return text;
  }

  function centsFrom(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? BigInt(Math.round(value * 100)) : null;
    let text = clean(value).replace(/^R\$\s*/i, '').replace(/\s/g, '');
    if (!text) return null;
    if (text.includes(',')) {
      if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(text)) return null;
      text = text.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(text)) {
      text = text.replace(/\./g, '');
    } else if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) {
      return null;
    }
    const match = text.match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
    if (!match) return null;
    const cents = BigInt(match[2]) * 100n + BigInt((match[3] || '').padEnd(2, '0'));
    return match[1] ? -cents : cents;
  }

  function formatMoneyPlain(cents) {
    if (cents == null) return '';
    const value = typeof cents === 'bigint' ? cents : BigInt(cents);
    const abs = value < 0n ? -value : value;
    return `${value < 0n ? '-' : ''}${abs / 100n},${String(abs % 100n).padStart(2, '0')}`;
  }

  function formatMoneyBr(cents) {
    if (cents == null) return '';
    const value = typeof cents === 'bigint' ? cents : BigInt(cents);
    const abs = value < 0n ? -value : value;
    const whole = String(abs / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const frac = String(abs % 100n).padStart(2, '0');
    return `${value < 0n ? '-' : ''}${whole},${frac}`;
  }

  function rateToBasisPoints(rate) {
    const text = clean(rate).replace(/%$/, '').replace(',', '.');
    if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.split('.');
    const bps = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    return bps > 0n && bps <= 10000n ? bps : null;
  }

  function formatRate(rate) {
    const bps = rateToBasisPoints(rate);
    if (bps === null) return '';
    return `${bps / 100n},${String(bps % 100n).padStart(2, '0')}%`;
  }

  function calculateDeductionCents(baseCents, rate) {
    const base = centsFrom(baseCents);
    const bps = rateToBasisPoints(rate);
    if (base === null || base <= 0n || bps === null) return null;
    return (base * bps + 5000n) / 10000n;
  }

  /**
   * Recompõe a base bruta a partir do valor líquido ("Total a pagar" de faturas como CAERN e COSERN),
   * encontrando a base em centavos tal que `base - soma(deduções arredondadas) === líquido`.
   */
  function grossFromNetCents(netCents, rates) {
    const net = centsFrom(netCents);
    if (net === null || net <= 0n || !Array.isArray(rates) || !rates.length) return null;
    const bpsList = rates.map(rateToBasisPoints);
    if (bpsList.some(v => v === null)) return null;
    const totalBps = bpsList.reduce((sum, v) => sum + v, 0n);
    const netFactor = 10000n - totalBps;
    if (netFactor <= 0n) return null;

    const approx = (net * 10000n + netFactor / 2n) / netFactor;
    const sumDeductions = (candidate) => rates.reduce((sum, r) => sum + (calculateDeductionCents(candidate, r) || 0n), 0n);
    for (const delta of [0n, -1n, 1n, -2n, 2n]) {
      const candidate = approx + delta;
      if (candidate > 0n && candidate - sumDeductions(candidate) === net) return candidate;
    }
    return approx;
  }

  function nationalHolidays(year) {
    const pad = v => String(v).padStart(2, '0');
    const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
    const a = year % 19; const b = Math.floor(year / 100); const c = year % 100;
    const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    const goodFriday = new Date(Date.UTC(year, month - 1, day - 2));
    return [
      ...fixed.map(item => `${year}-${item}`),
      `${goodFriday.getUTCFullYear()}-${pad(goodFriday.getUTCMonth() + 1)}-${pad(goodFriday.getUTCDate())}`,
    ];
  }

  function parseBrDate(raw) {
    const match = clean(raw).match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    if (!match) return null;
    const day = Number(match[1]); const month = Number(match[2]); const year = Number(match[3]);
    const utc = new Date(Date.UTC(year, month - 1, day));
    if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
    return { text: match[0], day, month, year, iso: `${match[3]}-${match[2]}-${match[1]}`, utc };
  }

  function priorBusinessDay20(reference, holidays) {
    const parsed = reference instanceof Date
      ? { year: reference.getUTCFullYear(), month: reference.getUTCMonth() + 1 }
      : (typeof reference === 'string' ? parseBrDate(reference) : reference);
    if (!parsed || !parsed.year || !parsed.month) return null;
    const target = new Date(Date.UTC(parsed.year, parsed.month, 20));
    const holidaySet = new Set([...nationalHolidays(target.getUTCFullYear()), ...(holidays || [])]);
    while (target.getUTCDay() === 0 || target.getUTCDay() === 6 || holidaySet.has(target.toISOString().slice(0, 10))) {
      target.setUTCDate(target.getUTCDate() - 1);
    }
    const pad = n => String(n).padStart(2, '0');
    return `${pad(target.getUTCDate())}/${pad(target.getUTCMonth() + 1)}/${target.getUTCFullYear()}`;
  }

  function getDarfRateInfo(code, extraRates) {
    const key = normalizeDarfCode(code);
    if (!key) return null;
    if (extraRates && extraRates[key]) return extraRates[key];
    return DARF_RATES[key] || null;
  }

  function isStatewideSharedSupplier(cnpj) {
    const d = digits(cnpj);
    return d.length === 14 && (STATEWIDE_SHARED_SUPPLIERS.has(d) || STATEWIDE_SHARED_ROOTS.has(d.slice(0, 8)));
  }

  function findSupplierEntry(inventory, cnpj) {
    const supplierDigits = digits(cnpj);
    if (supplierDigits.length !== 14 || !inventory || !Array.isArray(inventory.credores)) return null;
    const exact = inventory.credores.find(item => digits(item.credor) === supplierDigits);
    if (exact) return exact;
    const root = supplierDigits.slice(0, 8);
    if (STATEWIDE_SHARED_ROOTS.has(root)) {
      return inventory.credores.find(item => digits(item.credor).slice(0, 8) === root) || null;
    }
    return null;
  }

  function buildCampusInventory(staticInventory, learnedStore, campusUasg) {
    const cleanUasg = digits(campusUasg);
    const byCnpj = new Map();
    const allowFullStatic = !cleanUasg || cleanUasg === STATIC_INVENTORY_CAMPUS_UASG;

    for (const supplier of staticInventory?.credores || []) {
      const credor = digits(supplier?.credor);
      if (credor.length !== 14) continue;
      if (!allowFullStatic && !isStatewideSharedSupplier(credor)) continue;
      byCnpj.set(credor, {
        credor,
        nomes: Array.isArray(supplier.nomes) ? supplier.nomes.slice() : [],
        nps: Array.isArray(supplier.nps) ? supplier.nps.slice() : [],
      });
    }

    const learnedCampus = cleanUasg && learnedStore?.byCampus && typeof learnedStore.byCampus === 'object'
      ? learnedStore.byCampus[cleanUasg]
      : null;
    if (learnedCampus && typeof learnedCampus === 'object') {
      for (const [rawCnpj, entry] of Object.entries(learnedCampus)) {
        const credor = digits(entry?.credor || rawCnpj);
        if (credor.length !== 14 || !Array.isArray(entry?.items) || !entry.items.length) continue;
        const syntheticNps = [];
        for (const item of entry.items) {
          const reps = Math.max(1, Math.min(20, Number(item.count) || 1));
          const ded = {
            situacao: clean(item.situacao).toUpperCase(),
            codigo_receita: normalizeDarfCode(item.codigo_receita),
            natureza: normalizeNatureCode(item.natureza),
            valor: '1,00',
            recolhedores: item.observedPct != null ? [{ percentual_efetivo_observado: Number(item.observedPct) }] : [],
          };
          for (let i = 0; i < reps; i += 1) {
            syntheticNps.push({ np: `learned-${i + 1}`, deducoes_observadas: [ded] });
          }
        }
        const existing = byCnpj.get(credor);
        if (existing) {
          const mergedNames = existing.nomes.slice();
          for (const n of entry.nomes || []) {
            if (n && !mergedNames.includes(n)) mergedNames.push(n);
          }
          byCnpj.set(credor, {
            credor,
            nomes: mergedNames,
            nps: [...existing.nps, ...syntheticNps],
          });
        } else {
          byCnpj.set(credor, {
            credor,
            nomes: Array.isArray(entry.nomes) ? entry.nomes.slice() : [],
            nps: syntheticNps,
          });
        }
      }
    }

    return { credores: [...byCnpj.values()] };
  }

  function resolveSupplierDeduction(inventory, cnpj, baseValue, options = {}) {
    const supplierDigits = digits(cnpj);
    if (supplierDigits.length !== 14) return null;
    const effectiveInventory = (options.campusUasg || options.learnedStore)
      ? buildCampusInventory(inventory, options.learnedStore, options.campusUasg)
      : inventory;
    const supplier = findSupplierEntry(effectiveInventory, supplierDigits);
    if (!supplier) return null;

    const inputCents = centsFrom(baseValue);
    const inputIsNet = options.valueKind === 'net'
      || (options.valueKind !== 'gross' && NET_INVOICE_SUPPLIERS.has(supplierDigits));
    const federalMap = new Map();
    let inssEntry = null;

    for (const np of supplier.nps || []) {
      for (const ded of np.deducoes_observadas || []) {
        const sit = clean(ded.situacao).toUpperCase();
        const valCents = centsFrom(ded.valor);
        if (valCents !== null && valCents <= 0n) continue;
        const code = normalizeDarfCode(ded.codigo_receita);
        if (!code) continue;

        if (FEDERAL_SITUATIONS.has(sit)) {
          const nature = normalizeNatureCode(ded.natureza);
          const key = `${code}|${nature}`;
          const observedPct = (ded.recolhedores || []).find(r => r && r.percentual_efetivo_observado != null)?.percentual_efetivo_observado ?? null;
          if (!federalMap.has(key)) {
            federalMap.set(key, { situation: sit, code, nature, count: 1, observedPct });
          } else {
            const current = federalMap.get(key);
            current.count += 1;
            if (current.observedPct == null && observedPct != null) current.observedPct = observedPct;
          }
        } else if (INSS_SITUATIONS.has(sit) && code === '1162') {
          const observedPct = (ded.recolhedores || []).find(r => r && r.percentual_efetivo_observado != null)?.percentual_efetivo_observado ?? null;
          if (!inssEntry) {
            inssEntry = { situation: sit, code: '1162', observedPct, count: 1 };
          } else {
            inssEntry.count += 1;
          }
        }
      }
    }

    const federalRaw = [...federalMap.values()];
    if (!federalRaw.length && !inssEntry) return null;

    const splitOrder = { '6243': 1, '6228': 2, '6230': 3 };
    const resolvedMeta = federalRaw.map((entry) => {
      const info = getDarfRateInfo(entry.code, options.extraRates);
      const rate = info?.rate || (entry.observedPct != null ? Number(entry.observedPct).toFixed(2) : null);
      return { entry, info, rate, split: Boolean(info?.split) };
    });
    resolvedMeta.sort((a, b) => {
      if (a.split && b.split) return (splitOrder[a.entry.code] || 9) - (splitOrder[b.entry.code] || 9);
      return b.entry.count - a.entry.count || a.entry.code.localeCompare(b.entry.code);
    });

    const allSplit = resolvedMeta.length > 1 && resolvedMeta.every(m => SPLIT_FEDERAL_CODES.has(m.entry.code));
    const mode = resolvedMeta.length === 0
      ? 'inss-only'
      : resolvedMeta.length === 1
        ? 'single'
        : allSplit
          ? 'split'
          : 'alternatives';

    // Quando o valor de entrada é líquido e há alíquota única/fatiada (ex.: CAERN), recompõe a base bruta exata.
    // Quando é líquido com múltiplas alíquotas possíveis/combináveis (ex.: COSERN 6147 + 6190), exibe apenas códigos e percentuais como possibilidade.
    const codesOnly = mode === 'alternatives' && inputIsNet;
    const sharedBaseCents = codesOnly
      ? null
      : (mode === 'single' || mode === 'split') && inputIsNet && inputCents !== null && inputCents > 0n
        ? (resolvedMeta.every(m => m.rate) ? grossFromNetCents(inputCents, resolvedMeta.map(m => m.rate)) : inputCents)
        : inputCents;

    const items = resolvedMeta.map(({ entry, info, rate, split }) => {
      const itemBaseCents = codesOnly ? null : sharedBaseCents;
      const amountCents = !codesOnly && itemBaseCents !== null && itemBaseCents > 0n && rate ? calculateDeductionCents(itemBaseCents, rate) : null;
      return {
        situation: entry.situation,
        code: entry.code,
        nature: entry.nature,
        label: info?.label || '',
        split,
        rate,
        rateDisplay: rate ? formatRate(rate) : '—',
        rateSource: info ? 'official' : 'observed',
        baseCents: itemBaseCents,
        basePlain: itemBaseCents !== null ? formatMoneyPlain(itemBaseCents) : '',
        baseBr: itemBaseCents !== null ? formatMoneyBr(itemBaseCents) : '',
        amountCents,
        amountPlain: amountCents !== null ? formatMoneyPlain(amountCents) : '',
        amountBr: amountCents !== null ? formatMoneyBr(amountCents) : '',
        count: entry.count,
      };
    });

    const baseCents = codesOnly ? null : sharedBaseCents;
    let totalRateBps = null;
    let totalCents = null;
    let netCents = !codesOnly && inputIsNet && inputCents !== null && inputCents > 0n ? inputCents : null;
    if ((mode === 'single' || mode === 'split') && items.length > 0) {
      const bpsList = items.map(item => rateToBasisPoints(item.rate));
      if (bpsList.every(v => v !== null)) {
        totalRateBps = bpsList.reduce((sum, v) => sum + v, 0n);
      }
      if (items.every(item => item.amountCents !== null)) {
        totalCents = items.reduce((sum, item) => sum + item.amountCents, 0n);
        if (baseCents !== null && baseCents > 0n) netCents = baseCents - totalCents;
      }
    }

    let inss = null;
    if (inssEntry) {
      const rate = inssEntry.observedPct != null && Math.abs(Number(inssEntry.observedPct) - 11) > 0.25
        ? Number(inssEntry.observedPct).toFixed(2)
        : '11.00';
      const inssBase = baseCents ?? inputCents;
      const amountCents = inssBase !== null && inssBase > 0n ? calculateDeductionCents(inssBase, rate) : null;
      inss = {
        situation: inssEntry.situation,
        code: '1162',
        label: 'INSS (ref.)',
        rate,
        rateDisplay: formatRate(rate),
        amountCents,
        amountPlain: amountCents !== null ? formatMoneyPlain(amountCents) : '',
        amountBr: amountCents !== null ? formatMoneyBr(amountCents) : '',
      };
    }

    return {
      cnpj: supplierDigits,
      supplierName: supplier.nomes?.[0] || '',
      mode,
      codesOnly,
      inputIsNet,
      inputCents,
      inputBr: inputCents !== null ? formatMoneyBr(inputCents) : '',
      baseCents,
      basePlain: baseCents !== null ? formatMoneyPlain(baseCents) : '',
      baseBr: baseCents !== null ? formatMoneyBr(baseCents) : '',
      items,
      inss,
      totalRateDisplay: totalRateBps !== null ? `${totalRateBps / 100n},${String(totalRateBps % 100n).padStart(2, '0')}%` : '',
      totalCents,
      totalPlain: totalCents !== null ? formatMoneyPlain(totalCents) : '',
      totalBr: totalCents !== null ? formatMoneyBr(totalCents) : '',
      netCents,
      netBr: netCents !== null ? formatMoneyBr(netCents) : '',
    };
  }

  // --- Auditoria local dos comprovantes SIAFI (print / printup / prints) ---

  function findFieldValue(fields, idRe, labelRe) {
    if (!Array.isArray(fields)) return '';
    const byId = idRe ? fields.find(f => f && idRe.test(String(f.id || '')) && clean(f.value)) : null;
    if (byId) return clean(byId.value);
    const byLabel = labelRe ? fields.find(f => f && labelRe.test(normalizeText(f.label)) && clean(f.value)) : null;
    return byLabel ? clean(byLabel.value) : '';
  }

  function extractLineAfterLabel(text, labelRe) {
    const lines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean);
    for (let i = 0; i < lines.length; i += 1) {
      const normalized = normalizeText(lines[i]).replace(/^\*\s*/, '');
      const inlineMatch = lines[i].match(/^[^:]+:\s*(.+)$/);
      if (labelRe.test(normalized)) {
        if (inlineMatch && clean(inlineMatch[1])) return clean(inlineMatch[1]);
        if (lines[i + 1]) return lines[i + 1];
      }
    }
    return '';
  }

  function extractDocBasics(record) {
    const basicSections = (record?.sections || []).filter(s => s && s.key === 'dados-basicos');
    const fields = basicSections.flatMap(s => s.fields || []);
    const tables = basicSections.flatMap(s => s.tables || []);
    const text = basicSections.map(s => s.text || '').join('\n');

    const cnpjRaw = findFieldValue(fields, /:credorDevedor$/i, /^codigo do credor|^credor/) || extractLineAfterLabel(text, /^codigo do credor/);
    const credorNomeRaw = findFieldValue(fields, /:nomeCredor|:razaoSocial/i, /^nome do credor|^razao social/) || extractLineAfterLabel(text, /^nome do credor/);
    const ugPagadoraRaw = findFieldValue(fields, /:ugPagadora$/i, /^ug pagadora|^unidade gestora pagadora/)
      || extractLineAfterLabel(text, /^ug pagadora|^unidade gestora pagadora/)
      || clean(record?.document?.ug);
    const valorRaw = findFieldValue(fields, /:valorDocumento|:valor$/i, /^valor do documento$|^valor$/) || extractLineAfterLabel(text, /^valor do documento/);
    const vencimentoRaw = findFieldValue(fields, /:dataVencimento/i, /^data de vencimento/) || extractLineAfterLabel(text, /^data de vencimento/);
    const pagamentoRaw = findFieldValue(fields, /:dataPagamento/i, /^data de pagamento/) || extractLineAfterLabel(text, /^data de pagamento/);

    // Data de Emissão do documento de origem (NF) na tabela Dados de Documentos de Origem.
    const emissionDates = [];
    for (const table of tables) {
      const headers = (table.headers || []).map(normalizeText);
      const emIdx = headers.findIndex(h => h.includes('data de emissao') || h === 'emissao');
      if (emIdx === -1) continue;
      for (const row of table.rows || []) {
        const cellText = clean(row?.[emIdx]?.text);
        const parsed = parseBrDate(cellText);
        if (parsed && !emissionDates.some(d => d.text === parsed.text)) emissionDates.push(parsed);
      }
    }
    if (!emissionDates.length) {
      const fieldEm = findFieldValue(fields, /dataEmissaoDocOrigem|dataEmissao$/i, /^data de emissao$/);
      const parsed = parseBrDate(fieldEm);
      if (parsed) emissionDates.push(parsed);
    }

    const ugDigits = digits(ugPagadoraRaw);
    return {
      cnpj: digits(cnpjRaw),
      credorNome: clean(credorNomeRaw),
      ugPagadora: ugDigits.length === 6 ? ugDigits : '',
      valorCents: centsFrom(valorRaw),
      valorRaw,
      vencimento: parseBrDate(vencimentoRaw),
      pagamento: parseBrDate(pagamentoRaw),
      emissionDates,
    };
  }

  function extractDeductionItemsFromSection(section) {
    if (!section || section.status === 'empty' || section.status === 'unavailable') return [];
    const fields = section.fields || [];
    const tables = section.tables || [];
    const text = String(section.text || '');

    // Agrupa campos por índice `listaDeducao:<n>:` quando os IDs do SIAFI estão presentes.
    const groups = new Map();
    for (const field of fields) {
      const m = String(field?.id || '').match(/listaDeducao:(\d+):/i);
      const key = m ? m[1] : 'default';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(field);
    }
    if (groups.size > 1 && groups.has('default')) groups.delete('default');
    if (groups.size === 0 && text) groups.set('0', []);

    const items = [];
    for (const [groupKey, groupFields] of groups.entries()) {
      const sitFromField = findFieldValue(groupFields, /situacao/i, /^situacao$/);
      const sitFromTitle = clean(section.situation).match(/\b([A-Z]{3}\d{3})\b/i)?.[1] || '';
      const sitFromText = text.match(/Situa[cç][aã]o\s*:\s*([A-Z]{3}\d{3})/i)?.[1] || '';
      const situacao = clean(sitFromField || sitFromTitle || sitFromText).toUpperCase().match(/\b([A-Z]{3}\d{3})\b/)?.[1] || '';

      const codigoRaw = findFieldValue(groupFields, /campoInscricaoA|darf|codigoReceita/i, /codigo de recolhimento|codigo.*darf|codigo.*receita/)
        || (groups.size === 1 ? extractLineAfterLabel(text, /codigo de recolhimento|codigo.*darf|codigo.*receita/) : '');
      const naturezaRaw = findFieldValue(groupFields, /campoInscricaoB|natureza/i, /natureza de rendimento/)
        || (groups.size === 1 ? extractLineAfterLabel(text, /natureza de rendimento/) : '');
      const valorRaw = findFieldValue(groupFields, /inputValorDeducao|valorItem|valorDeducao/i, /^valor do item|^valor da deducao|^valor$/)
        || (groups.size === 1 ? extractLineAfterLabel(text, /^valor do item|^valor da deducao/) : '');
      const vencRaw = findFieldValue(groupFields, /dataVencimento/i, /^data de vencimento/)
        || (groups.size === 1 ? extractLineAfterLabel(text, /^data de vencimento/) : '');
      const pagRaw = findFieldValue(groupFields, /dataPagamento/i, /^data de pagamento/)
        || (groups.size === 1 ? extractLineAfterLabel(text, /^data de pagamento/) : '');

      const recolhedores = [];
      for (const table of tables) {
        if (groupKey !== 'default' && groupKey !== '0' && table.id && /listaDeducao:(\d+):/i.test(table.id)) {
          const tm = table.id.match(/listaDeducao:(\d+):/i);
          if (tm && tm[1] !== groupKey) continue;
        }
        const headers = (table.headers || []).map(normalizeText);
        const baseIdx = headers.findIndex(h => h.includes('base de calculo') || h === 'base');
        const recIdx = headers.findIndex(h => h.includes('valor da receita') || h === 'receita');
        if (baseIdx === -1 || recIdx === -1) continue;
        for (const row of table.rows || []) {
          const baseCents = centsFrom(row?.[baseIdx]?.text);
          const receitaCents = centsFrom(row?.[recIdx]?.text);
          if (baseCents !== null || receitaCents !== null) {
            recolhedores.push({ baseCents, receitaCents });
          }
        }
      }

      if (!situacao && !codigoRaw && !valorRaw && !recolhedores.length) continue;

      items.push({
        groupKey,
        situacao,
        codigo: normalizeDarfCode(codigoRaw),
        natureza: normalizeNatureCode(naturezaRaw),
        valorCents: centsFrom(valorRaw),
        vencimento: parseBrDate(vencRaw),
        pagamento: parseBrDate(pagRaw),
        recolhedores,
      });
    }
    return items;
  }

  function extractPredocDetails(predoc) {
    const fields = predoc?.fields || [];
    const text = String(predoc?.text || '');
    const apuracaoRaw = findFieldValue(fields, /dataApuracao|periodoApuracao|apuracao/i, /data de apuracao|periodo de apuracao|apuracao/)
      || extractLineAfterLabel(text, /data de apuracao|periodo de apuracao/);
    const vencRaw = findFieldValue(fields, /dataVencimento|vencimento/i, /^data de vencimento/)
      || extractLineAfterLabel(text, /^data de vencimento/);
    const pagRaw = findFieldValue(fields, /dataPagamento/i, /^data de pagamento/)
      || extractLineAfterLabel(text, /^data de pagamento/);
    const codigoRaw = findFieldValue(fields, /codigoReceita|darf/i, /codigo.*receita|codigo.*darf/)
      || extractLineAfterLabel(text, /codigo.*receita|codigo.*darf/);
    const valorRaw = findFieldValue(fields, /valorPrincipal|valorReceita|valorTotal|valor$/i, /^valor principal|^valor da receita|^valor total|^valor$/)
      || extractLineAfterLabel(text, /^valor principal|^valor da receita|^valor total/);
    return {
      apuracao: parseBrDate(apuracaoRaw),
      vencimento: parseBrDate(vencRaw),
      pagamento: parseBrDate(pagRaw),
      codigo: normalizeDarfCode(codigoRaw),
      valorCents: centsFrom(valorRaw),
    };
  }

  function matchPredocForDeduction(predocs, item, index) {
    const captured = (predocs || []).filter(p => p && p.sectionKey === 'deducoes' && p.status === 'captured');
    if (!captured.length) return null;
    if (item.groupKey && item.groupKey !== 'default') {
      const byIndex = captured.find(p => new RegExp(`listaDeducao:${item.groupKey}:`, 'i').test(String(p.id || '')));
      if (byIndex) return byIndex;
    }
    if (item.codigo) {
      const byCode = captured.find(p => extractPredocDetails(p).codigo === item.codigo || String(p.row || '').includes(item.codigo));
      if (byCode) return byCode;
    }
    if (item.situacao) {
      const bySit = captured.find(p => String(p.row || '').toUpperCase().includes(item.situacao));
      if (bySit) return bySit;
    }
    return captured[index] || null;
  }

  function auditCaptureRecord(record, options = {}) {
    const alerts = [];
    const pushAlert = (severity, category, message) => {
      if (!message || alerts.some(a => a.category === category && a.message === message)) return;
      alerts.push({ severity, category, message });
    };
    if (!record || typeof record !== 'object') return alerts;

    // 1. Pré-docs sem preenchimento (Pagamento e Dedução) ou não capturados
    for (const predoc of record.predocs || []) {
      const where = predoc.sectionKey === 'dados-pagamento'
        ? 'pagamento'
        : predoc.sectionKey === 'deducoes'
          ? 'dedução'
          : (predoc.sectionKey || 'documento');
      const rowDesc = clean(predoc.row) || clean(predoc.id) || 'item sem identificação';
      if (predoc.status === 'missing' || predoc.filled === false) {
        pushAlert('error', 'predoc-missing', `Pré-doc de ${where} sem preenchimento: ${rowDesc}.`);
      } else if (predoc.status === 'skipped') {
        pushAlert('warning', 'predoc-skipped', `Pré-doc de ${where} não capturado (${rowDesc}); data de apuração não conferida.`);
      }
    }

    const basics = extractDocBasics(record);
    const dedSections = (record.sections || []).filter(s => s && s.key === 'deducoes');
    const dedItems = dedSections.flatMap(extractDeductionItemsFromSection);
    const effectiveCampus = basics.ugPagadora || digits(options.campusUasg);
    const supplierStandard = (options.inventory || options.learnedStore) && basics.cnpj
      ? resolveSupplierDeduction(options.inventory, basics.cnpj, basics.valorCents, {
          extraRates: options.extraRates,
          valueKind: 'gross',
          campusUasg: effectiveCampus.length === 6 ? effectiveCampus : undefined,
          learnedStore: options.learnedStore,
        })
      : null;

    const federalObserved = [];
    const federalPaymentDates = new Set();

    dedItems.forEach((item, index) => {
      const label = [item.situacao, item.codigo].filter(Boolean).join(' ') || `Item ${index + 1}`;
      const isFederal = FEDERAL_SITUATIONS.has(item.situacao);
      const isInss = INSS_SITUATIONS.has(item.situacao);
      const predoc = matchPredocForDeduction(record.predocs, item, index);
      const predocInfo = predoc ? extractPredocDetails(predoc) : null;

      if (isFederal) {
        federalObserved.push(item);
        if (item.pagamento) federalPaymentDates.add(item.pagamento.text);
      }

      // 2. Códigos e natureza contra a tabela oficial
      if (isFederal && item.codigo) {
        const rateInfo = getDarfRateInfo(item.codigo, options.extraRates);
        if (!rateInfo) {
          pushAlert('warning', 'code-mismatch', `${label}: código DARF ${item.codigo} não consta na tabela padrão da IN 1.234.`);
        }
        if (item.natureza && NATURE_TO_REVENUE[item.natureza]) {
          const expectedForNature = NATURE_TO_REVENUE[item.natureza];
          if (item.codigo !== expectedForNature && !SPLIT_FEDERAL_CODES.has(item.codigo)) {
            pushAlert('error', 'code-mismatch', `${label}: código DARF ${item.codigo} difere do padrão (${expectedForNature}) para a natureza ${item.natureza}.`);
          }
        }
        if (predocInfo?.codigo && predocInfo.codigo !== item.codigo) {
          pushAlert('error', 'code-mismatch', `${label}: código DARF na aba (${item.codigo}) difere do pré-doc (${predocInfo.codigo}).`);
        }
      }

      // 2b. Códigos e natureza contra o padrão consolidado do fornecedor
      if (supplierStandard && isFederal && supplierStandard.items.length > 0) {
        const expectedSummary = supplierStandard.items.map(i => `${i.code}/${i.nature || '—'}`).join(', ');
        if (item.codigo && !supplierStandard.items.some(i => i.code === item.codigo)) {
          pushAlert('error', 'code-mismatch', `${label}: código DARF ${item.codigo} difere do padrão do fornecedor (${expectedSummary}).`);
        }
        if (item.natureza && supplierStandard.items.some(i => i.nature) && !supplierStandard.items.some(i => i.nature === item.natureza)) {
          pushAlert('error', 'code-mismatch', `${label}: natureza ${item.natureza} difere do padrão do fornecedor (${expectedSummary}).`);
        }
      }

      // 3. Valor da dedução vs percentual × base de cálculo
      const rateInfo = isFederal ? getDarfRateInfo(item.codigo, options.extraRates) : null;
      const effectiveRate = rateInfo?.rate || (isInss && item.codigo === '1162' && supplierStandard?.inss?.rate) || null;
      if (effectiveRate) {
        const rateLabel = formatRate(effectiveRate);
        const rowsToCheck = item.recolhedores.length > 0
          ? item.recolhedores.map(r => ({ base: r.baseCents ?? basics.valorCents, actual: r.receitaCents ?? item.valorCents, hasOwnBase: r.baseCents !== null }))
          : [{ base: basics.valorCents, actual: item.valorCents, hasOwnBase: false }];

        for (const checkRow of rowsToCheck) {
          if (checkRow.base !== null && checkRow.base > 0n && checkRow.actual !== null) {
            const expectedCents = calculateDeductionCents(checkRow.base, effectiveRate);
            if (expectedCents !== null) {
              const diff = checkRow.actual - expectedCents;
              const absDiff = diff < 0n ? -diff : diff;
              if (absDiff > 0n) {
                const severity = absDiff > 1n ? 'error' : 'warning';
                pushAlert(
                  severity,
                  'value-mismatch',
                  `${label} (${rateLabel}): dedução R$ ${formatMoneyBr(checkRow.actual)} não bate com ${rateLabel} de R$ ${formatMoneyBr(checkRow.base)} (esperado R$ ${formatMoneyBr(expectedCents)}).`,
                );
              }
            }
          }
          if (isFederal && checkRow.hasOwnBase && basics.valorCents !== null && checkRow.base !== null && checkRow.base !== basics.valorCents) {
            pushAlert(
              'warning',
              'base-mismatch',
              `${label}: base de cálculo (R$ ${formatMoneyBr(checkRow.base)}) difere do valor bruto do DH (R$ ${formatMoneyBr(basics.valorCents)}).`,
            );
          }
        }
      }

      // 4. Datas: apuração (pré-doc), vencimento e pagamento
      if (predocInfo?.vencimento && item.vencimento && predocInfo.vencimento.text !== item.vencimento.text) {
        pushAlert('error', 'date-mismatch', `${label}: vencimento da aba (${item.vencimento.text}) difere do pré-doc (${predocInfo.vencimento.text}).`);
      }
      if (predocInfo?.pagamento && item.pagamento && predocInfo.pagamento.text !== item.pagamento.text) {
        pushAlert('error', 'date-mismatch', `${label}: data de pagamento da aba (${item.pagamento.text}) difere do pré-doc (${predocInfo.pagamento.text}).`);
      }
      if (isFederal && predocInfo?.apuracao && item.pagamento && predocInfo.apuracao.text !== item.pagamento.text) {
        pushAlert('error', 'date-mismatch', `${label}: data de apuração do pré-doc (${predocInfo.apuracao.text}) não bate com a data de pagamento (${item.pagamento.text}).`);
      }
      if (isInss && predocInfo?.apuracao && basics.emissionDates.length === 1 && predocInfo.apuracao.text !== basics.emissionDates[0].text) {
        pushAlert('error', 'date-mismatch', `${label} (INSS): data de apuração do pré-doc (${predocInfo.apuracao.text}) não bate com a emissão da NF (${basics.emissionDates[0].text}).`);
      }

      const refForDue = isFederal
        ? (predocInfo?.apuracao || item.pagamento)
        : isInss
          ? (predocInfo?.apuracao || (basics.emissionDates.length === 1 ? basics.emissionDates[0] : null))
          : null;
      const dueDate = item.vencimento || predocInfo?.vencimento;
      if (refForDue && dueDate) {
        const expectedDue = priorBusinessDay20(refForDue, options.holidays);
        if (expectedDue && dueDate.text !== expectedDue) {
          pushAlert('error', 'date-mismatch', `${label}: vencimento (${dueDate.text}) difere do dia 20 útil seguinte (${expectedDue}) para referência ${refForDue.text}.`);
        }
      }
      if (item.pagamento && dueDate && item.pagamento.utc > dueDate.utc) {
        pushAlert('error', 'date-mismatch', `${label}: data de pagamento (${item.pagamento.text}) é posterior ao vencimento (${dueDate.text}).`);
      }
    });

    // Checagem consolidada de códigos faltantes no padrão fatiado (ex.: CAERN com apenas 2 dos 3 DARFs)
    if (supplierStandard && supplierStandard.mode === 'split' && federalObserved.length > 0) {
      const observedCodes = new Set(federalObserved.map(i => i.codigo).filter(Boolean));
      const missing = supplierStandard.items.map(i => i.code).filter(code => !observedCodes.has(code));
      if (missing.length > 0) {
        pushAlert('error', 'code-mismatch', `Falta(m) código(s) DARF do padrão do fornecedor: ${missing.join(', ')}.`);
      }
    }
    if (supplierStandard && supplierStandard.items.length > 0 && federalObserved.length === 0 && dedSections.length > 0) {
      const expectedSummary = supplierStandard.items.map(i => `${i.code}/${i.nature || '—'}`).join(', ');
      pushAlert('warning', 'code-mismatch', `Fornecedor tem padrão DARF (${expectedSummary}), mas o DH está sem dedução federal (conferir dispensa/Simples Nacional).`);
    }
    if (federalPaymentDates.size > 1) {
      pushAlert('warning', 'date-mismatch', `Datas de pagamento divergentes entre deduções do mesmo DH (${[...federalPaymentDates].join(', ')}).`);
    }

    return alerts;
  }

  function extractLearnedObservationsFromRecord(record, alerts, fallbackCampusUasg) {
    if (!record || typeof record !== 'object') return null;
    if (Array.isArray(alerts) && alerts.some(a => a && a.severity === 'error' && (a.category === 'code-mismatch' || a.category === 'value-mismatch'))) {
      return null;
    }
    const basics = extractDocBasics(record);
    const campusUasg = basics.ugPagadora || digits(fallbackCampusUasg);
    if (campusUasg.length !== 6 || basics.cnpj.length !== 14 || basics.cnpj === '00000000000191') return null;

    const dedSections = (record.sections || []).filter(s => s && s.key === 'deducoes');
    const dedItems = dedSections.flatMap(extractDeductionItemsFromSection);
    const learned = [];
    for (const item of dedItems) {
      if (item.valorCents !== null && item.valorCents <= 0n) continue;
      const isFederal = FEDERAL_SITUATIONS.has(item.situacao) && Boolean(item.codigo);
      const isInss = INSS_SITUATIONS.has(item.situacao) && item.codigo === '1162';
      if (!isFederal && !isInss) continue;
      let observedPct = null;
      const rec = (item.recolhedores || []).find(r => r && r.baseCents && r.baseCents > 0n && r.receitaCents && r.receitaCents > 0n);
      if (rec) {
        observedPct = Number((Number(rec.receitaCents) / Number(rec.baseCents) * 100).toFixed(4));
      } else if (isFederal) {
        const info = getDarfRateInfo(item.codigo);
        if (info?.rate) observedPct = Number(info.rate);
      }
      learned.push({
        situacao: item.situacao,
        codigo_receita: item.codigo,
        natureza: isFederal ? (item.natureza || '') : '',
        observedPct,
      });
    }
    if (!learned.length) return null;
    return {
      campusUasg,
      credor: basics.cnpj,
      nome: basics.credorNome || '',
      items: learned,
      observedAt: new Date().toISOString(),
    };
  }

  function mergeLearnedPatternStore(store, observation) {
    const base = store && typeof store === 'object' && store.byCampus && typeof store.byCampus === 'object'
      ? { version: 1, byCampus: { ...store.byCampus } }
      : { version: 1, byCampus: {} };
    if (!observation || !observation.campusUasg || !observation.credor || !Array.isArray(observation.items) || !observation.items.length) {
      return base;
    }
    const uasg = digits(observation.campusUasg);
    const cnpj = digits(observation.credor);
    if (uasg.length !== 6 || cnpj.length !== 14) return base;

    const campusMap = { ...(base.byCampus[uasg] || {}) };
    const existing = campusMap[cnpj] || { credor: cnpj, nomes: [], items: [], updatedAt: '' };
    const names = Array.isArray(existing.nomes) ? existing.nomes.slice() : [];
    if (observation.nome && !names.includes(observation.nome)) names.push(observation.nome);

    const itemMap = new Map();
    for (const prev of existing.items || []) {
      const key = `${clean(prev.situacao).toUpperCase()}|${normalizeDarfCode(prev.codigo_receita)}|${normalizeNatureCode(prev.natureza)}`;
      itemMap.set(key, { ...prev });
    }
    for (const next of observation.items) {
      const sit = clean(next.situacao).toUpperCase();
      const code = normalizeDarfCode(next.codigo_receita);
      const nature = normalizeNatureCode(next.natureza);
      if (!sit || !code) continue;
      const key = `${sit}|${code}|${nature}`;
      const prev = itemMap.get(key);
      if (prev) {
        prev.count = (Number(prev.count) || 1) + 1;
        if (next.observedPct != null) prev.observedPct = next.observedPct;
        prev.updatedAt = observation.observedAt || new Date().toISOString();
      } else {
        itemMap.set(key, {
          situacao: sit,
          codigo_receita: code,
          natureza: nature,
          observedPct: next.observedPct ?? null,
          count: 1,
          updatedAt: observation.observedAt || new Date().toISOString(),
        });
      }
    }

    campusMap[cnpj] = {
      credor: cnpj,
      nomes: names.slice(0, 3),
      items: [...itemMap.values()],
      updatedAt: observation.observedAt || new Date().toISOString(),
    };

    const entries = Object.entries(campusMap);
    if (entries.length > MAX_LEARNED_SUPPLIERS_PER_CAMPUS) {
      entries.sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')));
      base.byCampus[uasg] = Object.fromEntries(entries.slice(0, MAX_LEARNED_SUPPLIERS_PER_CAMPUS));
    } else {
      base.byCampus[uasg] = campusMap;
    }
    return base;
  }

  scope.SiagesSiafiDeductionRules = {
    DARF_RATES,
    NATURE_TO_REVENUE,
    SPLIT_FEDERAL_CODES,
    NET_INVOICE_SUPPLIERS,
    STATIC_INVENTORY_CAMPUS_UASG,
    LEARNED_PATTERNS_STORAGE_KEY,
    STATEWIDE_SHARED_SUPPLIERS,
    STATEWIDE_SHARED_ROOTS,
    isStatewideSharedSupplier,
    buildCampusInventory,
    extractLearnedObservationsFromRecord,
    mergeLearnedPatternStore,
    centsFrom,
    formatMoneyPlain,
    formatMoneyBr,
    formatRate,
    calculateDeductionCents,
    grossFromNetCents,
    parseBrDate,
    priorBusinessDay20,
    getDarfRateInfo,
    resolveSupplierDeduction,
    auditCaptureRecord,
  };
})(globalThis);
