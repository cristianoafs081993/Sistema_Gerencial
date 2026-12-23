/**
 * SIAGES - gatilhos leves dos atalhos carregados sob demanda (carregamento híbrido, 1.9.135).
 *
 * Fora dos sites de trabalho (SIAGES, SUAP, SIAFI e Comprasnet), os atalhos de clique (Ctrl+;) e o
 * menu de colagem (Alt+V) não entram com a página. Este script só escuta essas duas teclas: no
 * primeiro uso pede ao background que injete o recurso neste frame e então o aciona. Quando o
 * recurso já está carregado no frame, não faz nada e deixa o próprio recurso tratar a tecla.
 *
 * O Ctrl+; precisa deste gatilho porque o Chrome não aceita ";" em chrome.commands. O Alt+V
 * normalmente chega pelo comando do manifesto (tratado no background); aqui fica a reserva para
 * quando o comando não está associado a essa tecla.
 */
(function () {
  if (window.__siagesOnDemandShortcutsLoaded) return;
  window.__siagesOnDemandShortcutsLoaded = true;

  const SOURCE = 'siages-on-demand-shortcuts';
  const NOTICE_ID = 'siages-stale-extension-notice';
  const pending = new Set();
  let noticeTimer = null;

  // Extensão atualizada com a página aberta: este script perde o contato com o background e não há
  // como injetar o recurso. Avisa em vez de engolir a tecla em silêncio.
  function showStaleNotice() {
    let notice = document.getElementById(NOTICE_ID);
    if (!notice) {
      notice = document.createElement('div');
      notice.id = NOTICE_ID;
      notice.setAttribute('role', 'status');
      notice.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:calc(100vw - 32px);'
        + 'padding:8px 12px;border-radius:8px;background:#0f172a;color:#fff;font:600 13px/1.4 "Segoe UI",Roboto,Arial,sans-serif;';
      document.documentElement.appendChild(notice);
    }
    notice.textContent = 'A extensão SIAGES foi atualizada. Recarregue esta página (F5) para usar o atalho.';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => notice.remove(), 6000);
  }

  function featureForEvent(event) {
    const isClickHints = (event.ctrlKey || event.metaKey) && !event.altKey
      && (event.key === ';' || event.code === 'Semicolon');
    if (isClickHints) return window.__suapeClickHintsLoaded ? null : 'click-hints';

    const isProcessPaste = event.altKey && !event.ctrlKey && !event.metaKey
      && (event.key === 'v' || event.key === 'V' || event.code === 'KeyV');
    if (isProcessPaste) return window.__suapeProcessPastePickerLoaded ? null : 'process-paste';

    return null;
  }

  function activate(feature) {
    if (feature === 'click-hints') window.__suapeClickHintsToggle?.();
    else window.__suapeProcessPastePicker?.togglePicker?.();
  }

  function handleKeydown(event) {
    const feature = featureForEvent(event);
    if (!feature) return;
    event.preventDefault();
    event.stopPropagation();
    // Tecla repetida enquanto a primeira injeção não terminou não pede outra.
    if (pending.has(feature)) return;
    if (!globalThis.chrome?.runtime?.sendMessage) {
      showStaleNotice();
      return;
    }
    pending.add(feature);
    try {
      chrome.runtime.sendMessage({ source: SOURCE, type: 'load-feature', feature }, (response) => {
        void chrome.runtime.lastError;
        pending.delete(feature);
        if (response?.ok) activate(feature);
      });
    } catch {
      // Contexto da extensão invalidado (extensão recarregada com a página aberta).
      pending.delete(feature);
      showStaleNotice();
    }
  }

  document.addEventListener('keydown', handleKeydown, true);
})();
