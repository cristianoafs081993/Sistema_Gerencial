(function (scope) {
  // Cache compartilhado dos dados da paleta Ctrl+K (empenhos e contratos) no service worker.
  // Antes cada página do SUAP baixava os três conjuntos de novo, porque o cache vivia só na memória
  // da página. Aqui o resultado fica em chrome.storage.session (memória do navegador, sem eventos
  // para os content scripts) e vale para todas as abas por DATA_TTL_MS. Quando vence, a paleta
  // recebe o dado antigo na hora e o service worker atualiza em segundo plano.
  const SOURCE = 'siages-palette-data';
  const DATA_KEY = 'siages-palette-data';
  const DETAILS_KEY = 'siages-palette-contract-details';
  const DATA_TTL_MS = 15 * 60 * 1000;
  const DETAIL_TTL_MS = 10 * 60 * 1000;
  const MAX_DETAILS = 30;
  const REITORIA_UASG = '158155';
  const CONTRACT_SCOPE_REASONS = 'ug_campus,reitoria_com_empenho_campus,reitoria_com_fatura_campus';

  function cleanCampusUasg(value) {
    const clean = String(value || '').trim();
    return /^\d{6}$/.test(clean) ? clean : '';
  }

  function cleanContractId(value) {
    const clean = String(value ?? '').trim();
    return /^[\w-]{1,64}$/.test(clean) ? clean : '';
  }

  function buildPaletteQueries(campusUasg) {
    const campus = encodeURIComponent(campusUasg);
    return {
      empenhos: [
        'empenhos',
        `select=id,campus_uasg,numero,descricao,valor,natureza_despesa,plano_interno,favorecido_nome,favorecido_documento,valor_liquidado,valor_liquidado_oficial,valor_pago_oficial,valor_liquidado_a_pagar,status,tipo,rap_inscrito,rap_a_liquidar,rap_liquidado,rap_pago,saldo_rap_oficial,processo&campus_uasg=eq.${campus}&order=numero.desc&limit=1500`,
      ],
      // O filtro de unidade replica no servidor o que a paleta já descartava no navegador:
      // só chegam os contratos do campus, os sem unidade e os da Reitoria.
      contratosApi: [
        'contratos_api',
        `select=id,numero,fornecedor_nome,fornecedor_documento,unidade_codigo,unidade_nome,unidade_origem_codigo,unidade_origem_nome,objeto,processo,vigencia_inicio,vigencia_fim,vigencia_inicio_derivada,vigencia_fim_derivada,valor_global,valor_acumulado,situacao_derivada,campus_scope_reason&situacao_derivada=eq.true&campus_scope_reason=in.(${CONTRACT_SCOPE_REASONS})&or=(unidade_codigo.is.null,unidade_codigo.eq.${campus},unidade_origem_codigo.eq.${campus},unidade_codigo.eq.${REITORIA_UASG})&order=numero.asc`,
      ],
      contratosLocais: [
        'contratos',
        `select=id,numero,contratada,valor,data_inicio,data_termino&campus_uasg=eq.${campus}`,
      ],
    };
  }

  function buildContractDetailQueries(contractId) {
    const id = encodeURIComponent(contractId);
    return {
      faturas: ['contratos_api_faturas', `contrato_api_id=eq.${id}&order=data_emissao.desc`],
      itens: ['contratos_api_itens', `contrato_api_id=eq.${id}&order=numero_item_compra.asc`],
      empenhos: ['contratos_api_empenhos', `contrato_api_id=eq.${id}&order=data_emissao.desc`],
      historicos: ['contratos_api_historico', `contrato_api_id=eq.${id}&order=data_assinatura.asc`],
    };
  }

  async function fetchAll(queries, token, fetchJson) {
    const names = Object.keys(queries);
    const settled = await Promise.allSettled(names.map((name) => fetchJson(queries[name][0], queries[name][1], token)));
    const datasets = {};
    let complete = true;
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value)) {
        datasets[names[index]] = result.value;
      } else {
        datasets[names[index]] = null;
        complete = false;
      }
    });
    return { datasets, complete };
  }

  function createMemoryStorage() {
    const values = new Map();
    return {
      get: async (key) => values.get(key),
      set: async (key, value) => { values.set(key, value); },
      remove: async (key) => { values.delete(key); },
    };
  }

  // storage: { get(key), set(key, value), remove(key) } assíncronos.
  // getAuth: () => { token, userKey } — userKey separa o cache de cada conta (ou 'anon').
  // fetchJson: (table, query, token) => linhas da tabela.
  function createPaletteDataCache({ storage = createMemoryStorage(), getAuth, fetchJson, now = () => Date.now() }) {
    const inflight = new Map();

    async function readEntry(key) {
      try { return (await storage.get(key)) || null; } catch { return null; }
    }

    async function writeEntry(key, value) {
      try { await storage.set(key, value); } catch { /* Sem cache: a próxima abertura consulta de novo. */ }
    }

    function refreshData(campusUasg, auth) {
      const flightKey = `${auth.userKey}|${campusUasg}`;
      if (inflight.has(flightKey)) return inflight.get(flightKey);
      const run = (async () => {
        const { datasets, complete } = await fetchAll(buildPaletteQueries(campusUasg), auth.token, fetchJson);
        const fetchedAt = now();
        if (complete) {
          await writeEntry(DATA_KEY, { campusUasg, userKey: auth.userKey, fetchedAt, datasets });
          return { datasets, fetchedAt, stale: false };
        }
        // Falha parcial: completa com o que já estava guardado e não grava, para tentar de novo depois.
        const previous = await readEntry(DATA_KEY);
        if (previous && previous.campusUasg === campusUasg && previous.userKey === auth.userKey) {
          for (const name of Object.keys(datasets)) {
            if (datasets[name] === null) datasets[name] = previous.datasets?.[name] ?? null;
          }
        }
        return { datasets, fetchedAt, stale: false, partial: true };
      })().finally(() => inflight.delete(flightKey));
      inflight.set(flightKey, run);
      return run;
    }

    async function getData({ campusUasg, force = false, waitFresh = false } = {}) {
      const campus = cleanCampusUasg(campusUasg);
      if (!campus) throw new Error('Campus inválido para os dados da paleta.');
      const auth = await getAuth();
      if (!force) {
        const entry = await readEntry(DATA_KEY);
        if (entry && entry.campusUasg === campus && entry.userKey === auth.userKey && entry.datasets) {
          const stale = now() - Number(entry.fetchedAt || 0) > DATA_TTL_MS;
          if (!stale) return { datasets: entry.datasets, fetchedAt: entry.fetchedAt, stale: false, cached: true };
          if (waitFresh) return refreshData(campus, auth);
          void refreshData(campus, auth).catch(() => undefined);
          return { datasets: entry.datasets, fetchedAt: entry.fetchedAt, stale: true, cached: true };
        }
      }
      return refreshData(campus, auth);
    }

    async function getContractDetail({ contractId, force = false } = {}) {
      const id = cleanContractId(contractId);
      if (!id) throw new Error('Contrato inválido.');
      const auth = await getAuth();
      const stored = (await readEntry(DETAILS_KEY)) || {};
      const detailKey = `${auth.userKey}|${id}`;
      const cached = stored[detailKey];
      if (!force && cached && now() - Number(cached.fetchedAt || 0) <= DETAIL_TTL_MS) {
        return { detail: cached.detail, fetchedAt: cached.fetchedAt, cached: true };
      }
      const { datasets, complete } = await fetchAll(buildContractDetailQueries(id), auth.token, fetchJson);
      const fetchedAt = now();
      if (complete) {
        const latest = (await readEntry(DETAILS_KEY)) || {};
        latest[detailKey] = { fetchedAt, detail: datasets };
        const keep = Object.entries(latest)
          .filter(([, value]) => now() - Number(value?.fetchedAt || 0) <= DETAIL_TTL_MS)
          .sort((left, right) => Number(right[1].fetchedAt) - Number(left[1].fetchedAt))
          .slice(0, MAX_DETAILS);
        await writeEntry(DETAILS_KEY, Object.fromEntries(keep));
      }
      return { detail: datasets, fetchedAt, cached: false };
    }

    async function clear() {
      inflight.clear();
      try { await storage.remove(DATA_KEY); } catch { /* noop */ }
      try { await storage.remove(DETAILS_KEY); } catch { /* noop */ }
    }

    return { getData, getContractDetail, clear };
  }

  scope.SiagesPaletteDataCache = {
    SOURCE,
    DATA_KEY,
    DETAILS_KEY,
    DATA_TTL_MS,
    DETAIL_TTL_MS,
    buildPaletteQueries,
    buildContractDetailQueries,
    createPaletteDataCache,
    createMemoryStorage,
  };
})(globalThis);
