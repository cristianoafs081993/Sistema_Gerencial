/**
 * SIAGES - gatilhos leves sob demanda (Ctrl+;, Alt+V e Alt+P para captura de preço).
 */
(function () {
  if (window.__siagesOnDemandShortcutsLoaded) return;
  window.__siagesOnDemandShortcutsLoaded = true;

  const SOURCE = 'siages-on-demand-shortcuts';
  const NOTICE_ID = 'siages-stale-extension-notice';
  const pending = new Set();
  let noticeTimer = null;

  function showToast(msg, isError) {
    let el = document.getElementById(NOTICE_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = NOTICE_ID;
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:calc(100vw - 32px);padding:9px 14px;border-radius:8px;color:#fff;font:600 13px/1.4 "Segoe UI",Roboto,Arial,sans-serif;';
      document.documentElement.appendChild(el);
    }
    el.style.background = isError ? '#b91c1c' : '#015F33';
    el.textContent = msg;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => el.remove(), 5500);
  }

  function showStaleNotice() {
    showToast('A extensão SIAGES foi atualizada. Recarregue esta página (F5) para usar o atalho.', true);
  }

  function capturePrice() {
    if (window.top !== window) return;
    if (!globalThis.chrome?.runtime?.sendMessage) return showStaleNotice();
    showToast('Capturando preço e print para o SIAGES...');
    try {
      chrome.runtime.sendMessage({ source: 'siages-price-research', type: 'capture-active-tab' }, (res) => {
        const err = globalThis.chrome?.runtime?.lastError;
        if (err || !res?.ok) return showToast(err?.message || res?.error || 'Falha ao capturar oferta.', true);
        const p = res.data?.price ? ` (R$ ${Number(res.data.price).toFixed(2).replace('.', ',')})` : '';
        showToast(res.data?.delivered
          ? `Cotação${p} + print enviados para o SIAGES.`
          : `Cotação${p} + print salvos! Abra /pesquisa-precos para importar.`);
      });
    } catch { showStaleNotice(); }
  }

  function featureForEvent(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === ';' || e.code === 'Semicolon')) {
      return window.__suapeClickHintsLoaded ? null : 'click-hints';
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V' || e.code === 'KeyV')) {
      return window.__suapeProcessPastePickerLoaded ? null : 'process-paste';
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) {
      return 'price-capture';
    }
    return null;
  }

  function activate(feature) {
    if (feature === 'click-hints') window.__suapeClickHintsToggle?.();
    else window.__suapeProcessPastePicker?.togglePicker?.();
  }

  document.addEventListener('keydown', (e) => {
    const feature = featureForEvent(e);
    if (!feature) return;
    e.preventDefault();
    e.stopPropagation();
    if (feature === 'price-capture') return capturePrice();
    if (pending.has(feature)) return;
    if (!globalThis.chrome?.runtime?.sendMessage) return showStaleNotice();
    pending.add(feature);
    try {
      chrome.runtime.sendMessage({ source: SOURCE, type: 'load-feature', feature }, (res) => {
        void chrome.runtime.lastError;
        pending.delete(feature);
        if (res?.ok) activate(feature);
      });
    } catch {
      pending.delete(feature);
      showStaleNotice();
    }
  }, true);
})();
