/**
 * SIAGES - Ponte entre a página /pesquisa-precos do SIAGES e o Service Worker da Extensão.
 */
(function () {
  'use strict';

  if (window.__siagesPriceResearchBridgeLoaded) return;
  window.__siagesPriceResearchBridgeLoaded = true;

  const PAGE_SOURCE = 'siages-price-research-page';
  const EXT_SOURCE = 'siages-price-research-extension';
  const RUNTIME_SOURCE = 'siages-price-research';

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== PAGE_SOURCE || !msg.type) return;

    if (msg.type === 'pull-pending-captures') {
      if (!globalThis.chrome?.runtime?.sendMessage) return;
      chrome.runtime.sendMessage(
        { source: RUNTIME_SOURCE, type: 'pull-pending-captures' },
        (response) => {
          void globalThis.chrome?.runtime?.lastError;
          const captures = response?.data?.captures;
          if (!Array.isArray(captures)) return;
          for (const item of captures) {
            window.postMessage(
              { source: EXT_SOURCE, type: 'captured-quote', payload: item },
              window.location.origin,
            );
          }
        },
      );
      return;
    }

    const requestId = msg.requestId;
    if (!globalThis.chrome?.runtime?.sendMessage) {
      window.postMessage(
        {
          source: EXT_SOURCE,
          requestId,
          ok: false,
          error: 'Extensão SIAGES indisponível. Recarregue a página.',
        },
        window.location.origin,
      );
      return;
    }

    try {
      chrome.runtime.sendMessage(
        {
          source: RUNTIME_SOURCE,
          type: msg.type,
          payload: msg.payload || {},
        },
        (response) => {
          const lastError = globalThis.chrome?.runtime?.lastError;
          if (lastError) {
            window.postMessage(
              {
                source: EXT_SOURCE,
                requestId,
                ok: false,
                error: lastError.message || 'Erro de comunicação com a extensão.',
              },
              window.location.origin,
            );
            return;
          }
          window.postMessage(
            {
              source: EXT_SOURCE,
              requestId,
              ok: Boolean(response?.ok),
              data: response?.data,
              error: response?.error,
            },
            window.location.origin,
          );
        },
      );
    } catch (error) {
      window.postMessage(
        {
          source: EXT_SOURCE,
          requestId,
          ok: false,
          error: error instanceof Error ? error.message : 'Contexto da extensão invalidado.',
        },
        window.location.origin,
      );
    }
  });

  if (globalThis.chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.source === RUNTIME_SOURCE && message.type === 'captured-quote' && message.payload) {
        window.postMessage(
          {
            source: EXT_SOURCE,
            type: 'captured-quote',
            payload: message.payload,
          },
          window.location.origin,
        );
      }
    });
  }
})();
