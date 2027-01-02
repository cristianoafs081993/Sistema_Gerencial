/**
 * SIAGES - Motor de pesquisa em e-commerce e captura de evidência (print) via Extensão.
 * Roda no Service Worker (background.js) sem necessidade de servidor VPS externo.
 */
(function () {
  'use strict';

  const MESSAGE_SOURCE = 'siages-price-research';
  const PENDING_CAPTURES_KEY = 'siages-price-research-pending-captures';
  const MAX_PENDING_CAPTURES = 10;
  const ALLOWED_SIAGES_ORIGINS = new Set([
    'https://www.siages.com.br',
    'https://siages.com.br',
    'http://localhost:5173',
    'http://localhost:8080',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
  ]);

  function isAllowedSiagesOrigin(rawUrl) {
    try {
      const parsed = new URL(rawUrl || '');
      if (ALLOWED_SIAGES_ORIGINS.has(parsed.origin)) return true;
      return (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') && parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function isValidExternalHttpUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl || '');
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function searchProvider(provider, query) {
    const parser = globalThis.SiagesPriceResearchParser;
    if (!parser) return [];
    const encoded = encodeURIComponent(query);

    if (provider === 'mercadolivre') {
      const resp = await fetchWithTimeout(
        `https://api.mercadolibre.com/sites/MLB/search?q=${encoded}&limit=8`,
        { headers: { Accept: 'application/json' } },
      );
      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        const parsed = parser.parseMercadoLivreApiJson(json, 8);
        if (parsed.length > 0) return parsed;
      }
      const htmlResp = await fetchWithTimeout(`https://lista.mercadolivre.com.br/${encoded}`);
      if (!htmlResp.ok) return [];
      const html = await htmlResp.text();
      return parser.parseGenericJsonLdOffers(html, 'https://lista.mercadolivre.com.br', 'mercadolivre', 8);
    }

    if (provider === 'amazon') {
      const resp = await fetchWithTimeout(`https://www.amazon.com.br/s?k=${encoded}`, {
        headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' },
      });
      if (!resp.ok) return [];
      const html = await resp.text();
      const parsed = parser.parseAmazonSearchHtml(html, 8);
      return parsed.length > 0
        ? parsed
        : parser.parseGenericJsonLdOffers(html, 'https://www.amazon.com.br', 'amazon', 8);
    }

    const urlByProvider = {
      kalunga: `https://www.kalunga.com.br/busca/1?q=${encoded}`,
      magalu: `https://www.magazineluiza.com.br/busca/${encoded}/`,
      kabum: `https://www.kabum.com.br/busca/${encoded}`,
    };
    const targetUrl = urlByProvider[provider];
    if (!targetUrl) return [];

    const resp = await fetchWithTimeout(targetUrl, {
      headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    return parser.parseGenericJsonLdOffers(html, targetUrl, provider, 8);
  }

  async function handleSearch(payload) {
    const query = String(payload?.query || '').trim();
    const providers = Array.isArray(payload?.providers) && payload.providers.length > 0
      ? payload.providers.map((p) => String(p).toLowerCase())
      : ['amazon', 'mercadolivre', 'kalunga'];

    if (!query) throw new Error('Informe um termo para pesquisar nas lojas.');

    const warnings = [];
    const settled = await Promise.allSettled(
      providers.map((provider) => searchProvider(provider, query)),
    );

    const results = [];
    const seen = new Set();
    settled.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        for (const item of outcome.value) {
          if (!item?.link || seen.has(item.link)) continue;
          seen.add(item.link);
          results.push(item);
        }
      } else {
        warnings.push(`${providers[index]}: não respondeu à busca automática.`);
      }
    });

    return { results, warnings };
  }

  // Função injetada na aba da loja para ler metadados padronizados (JSON-LD, OpenGraph, preço e texto de frete)
  function extractPageOfferMetadata() {
    const titleFromOg = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
    const pageTitle = titleFromOg || document.querySelector('h1')?.textContent || document.title || '';

    let jsonLdTitle = '';
    let jsonLdPrice = null;
    const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    for (const script of scripts) {
      try {
        const parsed = JSON.parse(script.textContent || '');
        const nodes = Array.isArray(parsed)
          ? parsed
          : (Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed]);
        for (const node of nodes) {
          const typeStr = String(node?.['@type'] || '').toLowerCase();
          if (typeStr.includes('product')) {
            if (!jsonLdTitle && node.name) jsonLdTitle = String(node.name);
            const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
            const rawPrice = offer?.price ?? offer?.lowPrice ?? node.price;
            if (rawPrice != null && jsonLdPrice == null) {
              const num = Number(String(rawPrice).replace(',', '.'));
              if (Number.isFinite(num) && num > 0) jsonLdPrice = num;
            }
          }
        }
      } catch {
        // Ignora JSON-LD malformado
      }
    }

    const metaPrice = document.querySelector('meta[property="product:price:amount"]')?.getAttribute('content')
      || document.querySelector('meta[itemprop="price"]')?.getAttribute('content')
      || '';

    const bodySnippet = (document.body?.innerText || '').slice(0, 6000);
    return {
      title: (jsonLdTitle || pageTitle).replace(/\s+/g, ' ').trim().slice(0, 220),
      jsonLdPrice,
      metaPrice,
      bodySnippet,
      url: window.location.href,
    };
  }

  function waitForTabComplete(tabId, timeoutMs = 15000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      };
      const onUpdated = (updatedId, info) => {
        if (updatedId === tabId && info.status === 'complete') {
          finish();
        }
      };
      const timer = setTimeout(finish, timeoutMs);
      chrome.tabs.onUpdated.addListener(onUpdated);
    });
  }

  async function extractMetadataFromTab(tabId, fallbackUrl, cep) {
    const parser = globalThis.SiagesPriceResearchParser;
    let extracted = { title: '', jsonLdPrice: null, metaPrice: '', bodySnippet: '', url: fallbackUrl };
    try {
      const injected = await chrome.scripting.executeScript({
        target: { tabId },
        func: extractPageOfferMetadata,
      });
      if (injected?.[0]?.result) {
        extracted = injected[0].result;
      }
    } catch {
      // Página pode bloquear script; segue com dados mínimos e print
    }

    const providerInfo = parser
      ? parser.inferProviderFromUrl(extracted.url || fallbackUrl)
      : { provider: 'web', displayLink: 'internet' };

    const price = extracted.jsonLdPrice
      ?? (parser ? parser.parseBrazilianPrice(extracted.metaPrice) : null)
      ?? (parser ? parser.parseBrazilianPrice(extracted.bodySnippet) : null);

    const freight = parser
      ? parser.detectFreightFromText(extracted.bodySnippet, cep || '')
      : { status: 'pending', total: null, cep: cep || '', text: 'Frete não detectado.' };

    return {
      title: extracted.title || '',
      price,
      url: extracted.url || fallbackUrl,
      provider: providerInfo.provider,
      displayLink: providerInfo.displayLink,
      freight,
    };
  }

  async function handleCaptureUrl(payload, sender) {
    const url = String(payload?.url || '').trim();
    const cep = String(payload?.cep || '').trim();
    if (!isValidExternalHttpUrl(url)) {
      throw new Error('URL inválida para captura de evidência.');
    }

    const callerWindowId = sender?.tab?.windowId;
    const callerTabId = sender?.tab?.id;

    const popupWindow = await chrome.windows.create({
      url,
      type: 'popup',
      width: 1280,
      height: 880,
      focused: true,
    });
    const popupTabId = popupWindow?.tabs?.[0]?.id;
    if (!popupWindow?.id || !popupTabId) {
      throw new Error('Não foi possível abrir a janela temporária para captura.');
    }

    try {
      await waitForTabComplete(popupTabId, 16000);
      await new Promise((resolve) => setTimeout(resolve, 1200));

      const metadata = await extractMetadataFromTab(popupTabId, url, cep);
      const dataUrl = await chrome.tabs.captureVisibleTab(popupWindow.id, { format: 'png' });

      return {
        dataUrl,
        title: metadata.title,
        price: metadata.price,
        provider: metadata.provider,
        displayLink: metadata.displayLink,
        url: metadata.url,
        capturedAt: new Date().toISOString(),
        freight: metadata.freight,
      };
    } finally {
      await chrome.windows.remove(popupWindow.id).catch(() => undefined);
      if (callerWindowId != null) {
        await chrome.windows.update(callerWindowId, { focused: true }).catch(() => undefined);
      }
      if (callerTabId != null) {
        await chrome.tabs.update(callerTabId, { active: true }).catch(() => undefined);
      }
    }
  }

  async function pushCapturedQuoteToSiages(capturedPayload) {
    const tabs = await chrome.tabs.query({});
    const siagesTabs = tabs.filter((tab) => {
      if (!tab.id || !tab.url) return false;
      try {
        const u = new URL(tab.url);
        return isAllowedSiagesOrigin(u.origin) && u.pathname.includes('/pesquisa-precos');
      } catch {
        return false;
      }
    });

    if (siagesTabs.length > 0) {
      let delivered = false;
      for (const tab of siagesTabs) {
        try {
          await chrome.tabs.sendMessage(tab.id, {
            source: MESSAGE_SOURCE,
            type: 'captured-quote',
            payload: capturedPayload,
          });
          delivered = true;
        } catch {
          // Aba pode estar descarregada; guarda no buffer abaixo se nenhuma receber
        }
      }
      if (delivered) return { delivered: true, tabCount: siagesTabs.length };
    }

    const stored = await chrome.storage.local.get(PENDING_CAPTURES_KEY);
    const list = Array.isArray(stored[PENDING_CAPTURES_KEY]) ? stored[PENDING_CAPTURES_KEY] : [];
    const next = [...list, capturedPayload].slice(-MAX_PENDING_CAPTURES);
    await chrome.storage.local.set({ [PENDING_CAPTURES_KEY]: next });
    return { delivered: false, queued: next.length };
  }

  async function handleCaptureActiveTab(sender) {
    const tab = sender?.tab;
    if (!tab?.id || !tab.windowId || !isValidExternalHttpUrl(tab.url)) {
      throw new Error('Abra a página de um produto antes de capturar a cotação.');
    }
    if (isAllowedSiagesOrigin(tab.url)) {
      throw new Error('Use este atalho na aba da loja (Amazon, Mercado Livre, etc.) que deseja capturar.');
    }

    const metadata = await extractMetadataFromTab(tab.id, tab.url, '');
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const capturedPayload = {
      title: metadata.title || tab.title || 'Oferta capturada',
      price: metadata.price,
      url: metadata.url,
      displayLink: metadata.displayLink,
      provider: metadata.provider,
      dataUrl,
      capturedAt: new Date().toISOString(),
      freight: metadata.freight,
    };

    const delivery = await pushCapturedQuoteToSiages(capturedPayload);
    return {
      ...delivery,
      title: capturedPayload.title,
      price: capturedPayload.price,
    };
  }

  async function handlePullPendingCaptures() {
    const stored = await chrome.storage.local.get(PENDING_CAPTURES_KEY);
    const list = Array.isArray(stored[PENDING_CAPTURES_KEY]) ? stored[PENDING_CAPTURES_KEY] : [];
    if (list.length > 0) {
      await chrome.storage.local.remove(PENDING_CAPTURES_KEY);
    }
    return { captures: list };
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.source !== MESSAGE_SOURCE) return undefined;

    if (message.type === 'capture-active-tab') {
      void handleCaptureActiveTab(sender)
        .then((data) => respond({ ok: true, data }))
        .catch((error) => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }

    if (!isAllowedSiagesOrigin(sender?.url || sender?.tab?.url)) {
      respond({ ok: false, error: 'Origem não autorizada para ponte de Pesquisa de Preços.' });
      return false;
    }

    if (message.type === 'ping') {
      const version = chrome.runtime.getManifest?.()?.version || '';
      respond({
        ok: true,
        data: {
          version,
          capabilities: ['search', 'capture', 'page-capture'],
        },
      });
      return false;
    }

    if (message.type === 'search') {
      void handleSearch(message.payload)
        .then((data) => respond({ ok: true, data }))
        .catch((error) => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }

    if (message.type === 'capture-url') {
      void handleCaptureUrl(message.payload, sender)
        .then((data) => respond({ ok: true, data }))
        .catch((error) => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }

    if (message.type === 'pull-pending-captures') {
      void handlePullPendingCaptures()
        .then((data) => respond({ ok: true, data }))
        .catch((error) => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }

    return undefined;
  });
})();
