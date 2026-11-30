/**
 * Observabilidade de uso da extensão: conta aberturas da paleta (Ctrl+K), comandos e atalhos
 * escolhidos, atalhos de texto expandidos e teclas de atalho do Chrome.
 *
 * Só contadores por dia, comando e sistema (SUAP, SIAFI...): nada do conteúdo da página, do texto
 * digitado ou dos números de processo sai daqui. A fila fica em chrome.storage.local e vai ao SIAGES
 * (rpc/record_usage_batch) a cada 5 min ou quando junta 50 itens. Sem login, a fila espera até 7 dias.
 */
(function (scope) {
  const SOURCE = 'siages-usage-telemetry';
  const QUEUE_KEY = 'siages-usage-queue';
  const KINDS = new Set(['palette_open', 'palette_command', 'text_snippet', 'keyboard_command']);
  const FLUSH_INTERVAL_MS = 5 * 60 * 1000;
  const FLUSH_AT_ITEMS = 50;
  const MAX_ITEMS = 300;
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

  function hostContext(url) {
    let host = '';
    try {
      host = new URL(String(url || '')).hostname.toLowerCase();
    } catch (_) {
      return 'outro';
    }
    if (host === 'suap.ifrn.edu.br' || host.endsWith('.suap.ifrn.edu.br')) return 'suap';
    if (host.includes('siafi')) return 'siafi';
    if (host.includes('comprasnet') || host.includes('compras.gov.br') || host.startsWith('cnetmobile.')) return 'comprasnet';
    if (host.includes('siages')) return 'siages';
    if (host.startsWith('www.google.') || host.startsWith('google.')) return 'google';
    return 'outro';
  }

  /** Mantém só caracteres aceitos pelo servidor (^[A-Za-z0-9_./:#@ -]{1,80}$). */
  function normalizeName(value) {
    const text = String(value || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9_./:#@ -]/g, '_')
      .trim()
      .slice(0, 80);
    return text || null;
  }

  /** Nome do comando escolhido na paleta, sem dados da página (números de processo, NEs etc.). */
  function paletteResultName(result) {
    const type = String(result?.type || '');
    const data = result?.data || {};
    if (type === 'action' || type === 'process_action') return normalizeName(data.id || type);
    if (type === 'screen') return normalizeName(`screen:${data.id || data.path || 'tela'}`);
    return normalizeName(type || 'resultado');
  }

  function localDay(timestamp) {
    const date = new Date(timestamp);
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function createUsageTelemetry({ storage, getAccessToken, fetchRest, now = () => Date.now() }) {
    let chain = Promise.resolve();
    let flushing = null;

    function serialize(task) {
      const run = chain.then(task, task);
      chain = run.catch(() => undefined);
      return run;
    }

    async function readQueue() {
      const stored = await storage.get(QUEUE_KEY).catch(() => ({}));
      const queue = stored?.[QUEUE_KEY];
      if (!queue || typeof queue !== 'object' || !queue.items || typeof queue.items !== 'object') {
        return { items: {}, lastFlushAt: 0 };
      }
      return queue;
    }

    function writeQueue(queue) {
      return storage.set({ [QUEUE_KEY]: queue });
    }

    function prune(queue) {
      const cutoff = now() - MAX_AGE_MS;
      const entries = Object.entries(queue.items).filter(([, item]) => Date.parse(item.last_used_at) >= cutoff);
      // Fila cheia: descarta os mais antigos.
      entries.sort((a, b) => Date.parse(b[1].last_used_at) - Date.parse(a[1].last_used_at));
      queue.items = Object.fromEntries(entries.slice(0, MAX_ITEMS));
      return queue;
    }

    async function track(event) {
      const kind = String(event?.kind || '');
      const name = normalizeName(event?.name);
      if (!KINDS.has(kind) || !name) return { ok: false };
      const context = hostContext(event?.url);
      const timestamp = now();

      const shouldFlush = await serialize(async () => {
        const queue = prune(await readQueue());
        const key = `${localDay(timestamp)}|${kind}|${name}|${context}`;
        const item = queue.items[key] || { source: 'extension', kind, name, context, uses: 0 };
        item.uses += 1;
        item.last_used_at = new Date(timestamp).toISOString();
        queue.items[key] = item;
        await writeQueue(queue);
        return (
          Object.keys(queue.items).length >= FLUSH_AT_ITEMS ||
          timestamp - Number(queue.lastFlushAt || 0) >= FLUSH_INTERVAL_MS
        );
      });

      if (shouldFlush) void flush().catch(() => undefined);
      return { ok: true };
    }

    async function flush() {
      // Um envio em andamento leva só o que já estava na fila: espera e envia o restante.
      if (flushing) return flushing.catch(() => undefined).then(() => flush());
      flushing = (async () => {
        const accessToken = await getAccessToken().catch(() => null);
        const snapshot = await serialize(async () => prune(await readQueue()));
        const keys = Object.keys(snapshot.items);
        if (!accessToken || !keys.length) {
          await serialize(async () => writeQueue({ ...prune(await readQueue()), lastFlushAt: now() }));
          return { ok: Boolean(accessToken), sent: 0 };
        }

        const features = keys.map((key) => snapshot.items[key]);
        await fetchRest('rpc/record_usage_batch', accessToken, {
          method: 'POST',
          body: JSON.stringify({ p_payload: { features } }),
        });

        // Remove só o que foi enviado; o que chegou durante o envio fica para a próxima vez.
        await serialize(async () => {
          const queue = await readQueue();
          for (const key of keys) {
            const sent = snapshot.items[key];
            const current = queue.items[key];
            if (!current) continue;
            const remaining = current.uses - sent.uses;
            if (remaining > 0) queue.items[key] = { ...current, uses: remaining };
            else delete queue.items[key];
          }
          queue.lastFlushAt = now();
          await writeQueue(queue);
        });
        return { ok: true, sent: keys.length };
      })().finally(() => {
        flushing = null;
      });
      return flushing;
    }

    return { track, flush };
  }

  /** Para os scripts de página: envia o evento ao service worker sem nunca lançar erro. */
  function report(kind, name) {
    try {
      if (!globalThis.chrome?.runtime?.sendMessage) return;
      chrome.runtime.sendMessage({ source: SOURCE, type: 'track', kind, name }, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      // Extensão recarregada com a aba aberta: ignora.
    }
  }

  scope.SiagesUsageTelemetry = {
    SOURCE,
    QUEUE_KEY,
    KINDS,
    FLUSH_INTERVAL_MS,
    hostContext,
    normalizeName,
    paletteResultName,
    createUsageTelemetry,
    report,
  };
})(globalThis);
