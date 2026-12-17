(function () {
  const STORAGE_KEY = 'siages_process_mappings_v2';
  const EXTENSION_STORAGE_KEY = 'siages_custom_process_mappings';

  function syncMappingsToExtension() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && globalThis.chrome?.storage?.local) {
        globalThis.chrome.storage.local.set({ [EXTENSION_STORAGE_KEY]: parsed }, () => {
          if (globalThis.chrome.runtime.lastError) {
            // Silencioso em caso de contexto invalidado
          }
        });
      }
    } catch (_) {}
  }

  // Sincroniza na carga inicial da pagina
  syncMappingsToExtension();

  // Escuta alteracoes via storage event
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      syncMappingsToExtension();
    }
  });

  // Escuta evento customizado disparado pelo SIAGES quando o usuario salva no editor
  window.addEventListener('siages:process-mappings-updated', (event) => {
    try {
      const mappings = event?.detail;
      if (Array.isArray(mappings) && globalThis.chrome?.storage?.local) {
        globalThis.chrome.storage.local.set({ [EXTENSION_STORAGE_KEY]: mappings });
      } else {
        syncMappingsToExtension();
      }
    } catch (_) {
      syncMappingsToExtension();
    }
  });

  // Escuta disparo da fila de anexacao das Bolsas a partir da aba Financeiro do projeto no SIAGES
  window.addEventListener('siages:bolsa-start-suap-upload', (event) => {
    try {
      const batchId = event?.detail?.batchId;
      if (!batchId || !globalThis.chrome?.runtime?.sendMessage) return;
      globalThis.chrome.runtime.sendMessage(
        { source: 'siages-imr-portal', type: 'start-bolsa-batch', batchId },
        () => {
          void globalThis.chrome?.runtime?.lastError;
        },
      );
    } catch (_) {}
  });

  // Escuta disparo da fila de anexacao IMR a partir da tela do fiscal no SIAGES
  window.addEventListener('siages:imr-start-suap-upload', (event) => {
    try {
      const batchId = event?.detail?.batchId;
      if (!batchId || !globalThis.chrome?.runtime?.sendMessage) return;
      globalThis.chrome.runtime.sendMessage(
        { source: 'siages-imr-portal', type: 'start-imr-batch', batchId },
        () => {
          void globalThis.chrome?.runtime?.lastError;
        },
      );
    } catch (_) {}
  });
})();
