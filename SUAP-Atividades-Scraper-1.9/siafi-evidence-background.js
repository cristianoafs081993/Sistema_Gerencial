(function () {
  'use strict';
  let lastCapture = 0;
  let queue = Promise.resolve();
  async function capture(sender) {
    const source = new URL(sender.url || '');
    if (source.origin !== 'https://siafi.tesouro.gov.br' || sender.frameId !== 0 || !sender.tab?.id) throw new Error('Captura permitida somente na aba SIAFI.');
    const [tab] = await chrome.tabs.query({ active: true, windowId: sender.tab.windowId });
    if (tab?.id !== sender.tab.id) throw new Error('Mantenha a aba SIAFI selecionada durante a captura.');
    const wait = Math.max(0, 600 - (Date.now() - lastCapture));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    // Check again after rate limiting so another tab is never captured by mistake.
    const [current] = await chrome.tabs.query({ active: true, windowId: sender.tab.windowId });
    if (current?.id !== sender.tab.id) throw new Error('A aba ativa mudou. Repita a captura no SIAFI.');
    lastCapture = Date.now();
    return chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
  }
  // prints: grava o PDF de cada DH direto em Downloads, sem o aviso de vários downloads do Chrome.
  async function download(message, sender) {
    const source = new URL(sender.url || '');
    if (source.origin !== 'https://siafi.tesouro.gov.br' || sender.frameId !== 0) throw new Error('Download permitido somente a partir do SIAFI.');
    if (!chrome.downloads?.download) throw new Error('A extensão não tem permissão de downloads.');
    const base64 = String(message.pdfBase64 || '');
    if (!base64 || !/^[A-Za-z0-9+/=]+$/.test(base64)) throw new Error('PDF inválido.');
    const name = String(message.fileName || 'SIAFI-comprovante.pdf').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '').slice(0, 160) || 'SIAFI-comprovante.pdf';
    const filename = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
    const id = await chrome.downloads.download({ url: `data:application/pdf;base64,${base64}`, filename, conflictAction: 'uniquify', saveAs: false });
    return { ok: true, id };
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.source === 'siages-siafi-evidence' && message.type === 'download') {
      void download(message, sender).then(respond).catch(error => respond({ ok: false, error: error.message }));
      return true;
    }
    if (message?.source !== 'siages-siafi-evidence' || message.type !== 'capture') return undefined;
    const job = queue.then(() => capture(sender));
    queue = job.catch(() => {});
    void job.then(dataUrl => respond({ ok: true, dataUrl })).catch(error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
