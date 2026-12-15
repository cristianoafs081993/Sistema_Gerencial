import { readFileSync } from 'node:fs';
import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

type BatchState = { active: boolean; paused: boolean; current: number; results: Array<{ code: string; ok: boolean; fileName?: string; error?: string }> };
type BatchApi = { parseRange: (text: string) => { year?: string; type?: string; first?: number; last?: number; error?: string }; open: (text: string) => void; available: () => boolean };
type TestWindow = typeof window & {
  __SIAGES_SIAFI_EVIDENCE_TEST__?: boolean;
  __siagesSiafiBatch?: { readState: () => BatchState | null; destroy: () => void };
  __siagesSiafiEvidence?: { destroy: () => void };
  __suapeCommandPaletteLoaded?: boolean;
  SiagesSiafiBatch: BatchApi;
  chrome?: unknown;
};

const prefix = 'form_manterDocumentoHabil';
const tabs = [['abaDadosBasicosId', 'Dados Básicos'], ['abaPrincipalComOrcamentoId', 'Principal Com Orçamento'], ['abaDeducaoId', 'Dedução'], ['abaDadosPagRecId', 'Dados de Pagamento']];
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');
let pages: number[][];
let page: number;
let opened: string[];
let paletteListeners: Array<Parameters<Document['addEventListener']>> = [];

// Lista "Documentos Hábeis encontrados" paginada e DH aberto por AJAX no mesmo documento, como no RichFaces.
function app() {
  let host = document.getElementById('siafi-app');
  if (!host) { host = document.createElement('div'); host.id = 'siafi-app'; document.body.prepend(host); }
  return host;
}
function showList() {
  const rows = pages[page].map(number => `<tr><td>158366</td><td><a href="#" data-dh="${number}">2026RP${String(number).padStart(6, '0')}</a></td></tr>`).join('');
  app().innerHTML = `<div id="mpStatusContainer" style="display:none"></div><span>Documentos Hábeis encontrados</span>
    <table><tbody>${rows}</tbody></table>
    <table class="rich-datascr"><tr><td class="rich-datascr-button" onclick="Event.fire(this, 'rich:datascroller:onscroll', {'page': 'previous'});" id="prev">◂</td>
    <td class="rich-datascr-button" onclick="Event.fire(this, 'rich:datascroller:onscroll', {'page': 'next'});" id="next">▸</td></tr></table>`;
  const prev = document.getElementById('prev')!, next = document.getElementById('next')!;
  prev.onclick = () => { if (page > 0) setTimeout(() => { page--; showList(); }, 300); };
  next.onclick = () => { if (page < pages.length - 1) setTimeout(() => { page++; showList(); }, 300); };
  if (page === 0) prev.className = 'rich-datascr-button-dsbld';
  if (page === pages.length - 1) next.className = 'rich-datascr-button-dsbld';
  app().querySelectorAll<HTMLAnchorElement>('a[data-dh]').forEach(anchor => {
    anchor.onclick = (event) => { event.preventDefault(); opened.push(anchor.textContent!); setTimeout(() => showDocument(Number(anchor.dataset.dh)), 400); };
  });
}
function showDocument(number: number) {
  app().innerHTML = `<div id="mpStatusContainer" style="display:none"></div><div id="divDH"><span id="${prefix}:ugEmitente_output">158366</span><span id="${prefix}:anoExercicioSiafi">2026</span>
    <span id="${prefix}:codigoTipoDocHabil_outputText">RP</span><span id="${prefix}:numeroDocumentoHabil_outputText">${String(number).padStart(6, '0')}</span>
    <div id="${prefix}:abasDocHabil">${tabs.map(([id, title]) => `<input type="button" id="${prefix}:${id}" value="${title}" class="btn-aba-dh${id === 'abaDadosBasicosId' ? ' btn-aba-dh-selecionada' : ''}">`).join('')}
    <div id="panel"><label for="${prefix}:processo">Processo:</label><span id="${prefix}:processo">23035.002988.2026-97</span></div></div>
    <input type="button" id="${prefix}:btnCancelar" value="Cancelar"><input type="button" id="${prefix}:btnRetornar" value="Retornar"></div>
    <div id="${prefix}:modalPredocContainer" style="display:none"></div>`;
  for (const [id] of tabs) document.getElementById(`${prefix}:${id}`)!.onclick = () => setTimeout(() => {
    for (const [candidate] of tabs) document.getElementById(`${prefix}:${candidate}`)!.classList.toggle('btn-aba-dh-selecionada', candidate === id);
  }, 200);
  document.getElementById(`${prefix}:btnCancelar`)!.onclick = () => { throw new Error('Cancelar não pode ser acionado.'); };
  document.getElementById(`${prefix}:btnRetornar`)!.onclick = () => setTimeout(showList, 400);
}

function loadScripts() {
  for (const file of ['siafi-evidence-core.js', 'siafi-evidence-pdf.js', 'siafi-evidence.js', 'siafi-evidence-batch.js']) window.eval(readFileSync(extensionFixturePath(file), 'utf8'));
}

beforeEach(() => {
  vi.useFakeTimers();
  pages = [[251, 252, 253, 254], [255, 256, 257, 258, 259, 260], [261, 262, 263, 264, 265, 266, 267, 268]];
  page = 0; opened = []; sessionStorage.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: { protocol: 'https:', hostname: 'siafi.tesouro.gov.br', pathname: '/siafi/consultarDH', href: 'https://siafi.tesouro.gov.br/siafi/consultarDH', origin: 'https://siafi.tesouro.gov.br' } });
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 300, width: 600, height: 300, toJSON: () => ({}) });
  const context = { drawImage: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(), measureText: (value: string) => ({ width: value.length * 10 }), fillStyle: '', font: '' };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,/9j/2Q==');
  vi.stubGlobal('Image', class { width = 1024; height = 768; onload?: () => void; set src(_value: string) { queueMicrotask(() => this.onload?.()); } });
  URL.createObjectURL = vi.fn().mockReturnValue('blob:test'); URL.revokeObjectURL = vi.fn();
  const testWindow = window as TestWindow;
  testWindow.__SIAGES_SIAFI_EVIDENCE_TEST__ = true;
  testWindow.chrome = { runtime: { sendMessage: async () => ({ ok: true, dataUrl: 'data:image/png;base64,AAA=' }) } };
  showList();
  loadScripts();
});
afterEach(() => {
  (window as TestWindow).__siagesSiafiBatch?.destroy();
  (window as TestWindow).__siagesSiafiEvidence?.destroy();
  for (const [type, listener, options] of paletteListeners) document.removeEventListener(type, listener, options);
  paletteListeners = [];
  delete (window as TestWindow).__suapeCommandPaletteLoaded;
  document.body.innerHTML = '';
  if (originalLocationDescriptor) Object.defineProperty(window, 'location', originalLocationDescriptor);
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('prints: captura de liquidações em lote no SIAFI', () => {
  it('entende a faixa em formatos curtos e completos', () => {
    const { parseRange } = (window as TestWindow).SiagesSiafiBatch;
    expect(parseRange('prints 2026RP000261 2026RP000268')).toEqual({ year: '2026', type: 'RP', first: 261, last: 268 });
    expect(parseRange('prints 2026RP261 268')).toEqual({ year: '2026', type: 'RP', first: 261, last: 268 });
    expect(parseRange('prints np 10 a 12')).toMatchObject({ type: 'NP', first: 10, last: 12 });
    // Sem tipo nem ano, usa os da lista aberta.
    expect(parseRange('prints 268-261')).toEqual({ year: '2026', type: 'RP', first: 261, last: 268 });
    expect(parseRange('prints 261').error).toMatch(/primeiro e o último/);
  });

  it('abre cada DH da faixa a partir da lista, captura, volta e percorre as páginas', async () => {
    const downloads: string[] = [];
    const linkDownloads: string[] = [];
    // O lote grava pelo chrome.downloads do worker (sem o aviso de vários downloads); o link não é usado.
    (window as TestWindow).chrome = { runtime: { sendMessage: async (message: { type: string; fileName?: string; pdfBase64?: string }) => {
      if (message.type === 'download') { expect(atob(message.pdfBase64!).startsWith('%PDF-1.4')).toBe(true); downloads.push(message.fileName!); return { ok: true, id: downloads.length }; }
      return { ok: true, dataUrl: 'data:image/png;base64,AAA=' };
    } } };
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (this.download) linkDownloads.push(this.download); else this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    (window as TestWindow).SiagesSiafiBatch.open('prints 2026RP000258 2026RP000262');
    await vi.runAllTimersAsync();
    const state = (window as TestWindow).__siagesSiafiBatch!.readState()!;
    expect(opened).toEqual(['2026RP000258', '2026RP000259', '2026RP000260', '2026RP000261', '2026RP000262']);
    expect(state.active).toBe(false);
    expect(state.results.map(result => [result.code, result.ok])).toEqual([
      ['2026RP000258', true], ['2026RP000259', true], ['2026RP000260', true], ['2026RP000261', true], ['2026RP000262', true],
    ]);
    expect(downloads).toEqual([258, 259, 260, 261, 262].map(number => `23035.002988.2026-97 - 2026RP000${number}.pdf`));
    expect(linkDownloads).toEqual([]);
    expect(document.getElementById('siages-siafi-prints')).toHaveTextContent('Lote concluído. 5 de 5 capturado(s)');
    // Termina na lista, nunca clicou em Cancelar.
    expect(document.querySelector('a[data-dh]')).not.toBeNull();
  });

  it('sem a API de downloads, cai no download pelo link e avisa no resumo', async () => {
    const linkDownloads: string[] = [];
    (window as TestWindow).chrome = { runtime: { sendMessage: async (message: { type: string }) => message.type === 'download'
      ? { ok: false, error: 'A extensão não tem permissão de downloads.' } : { ok: true, dataUrl: 'data:image/png;base64,AAA=' } } };
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (this.download) linkDownloads.push(this.download); else this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    (window as TestWindow).SiagesSiafiBatch.open('prints 251 251');
    await vi.runAllTimersAsync();
    expect(linkDownloads).toEqual(['23035.002988.2026-97 - 2026RP000251.pdf']);
    expect(document.getElementById('siages-siafi-prints')).toHaveTextContent('(salvo pelo link do navegador)');
  });

  it('registra números ausentes da lista e continua', async () => {
    pages = [[261, 263]];
    showList();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (!this.download) this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    (window as TestWindow).SiagesSiafiBatch.open('prints 261 263');
    await vi.runAllTimersAsync();
    const state = (window as TestWindow).__siagesSiafiBatch!.readState()!;
    expect(state.results.map(result => [result.code, result.ok, result.error])).toEqual([
      ['2026RP000261', true, undefined], ['2026RP000262', false, 'não está na lista'], ['2026RP000263', true, undefined],
    ]);
  });

  it('retoma o lote depois que o SIAFI recarrega a página no DH', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (!this.download) this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    page = 2;
    sessionStorage.setItem('siages-siafi-prints', JSON.stringify({ year: '2026', type: 'RP', first: 263, last: 264, current: 263, active: true, paused: false, results: [], pageMoves: 0, triedBack: false }));
    // Nova página carregada (recarga completa): o DH 263 já está aberto e os scripts sobem de novo.
    (window as TestWindow).__siagesSiafiBatch!.destroy();
    (window as TestWindow).__siagesSiafiEvidence!.destroy();
    sessionStorage.setItem('siages-siafi-prints', JSON.stringify({ year: '2026', type: 'RP', first: 263, last: 264, current: 263, active: true, paused: false, results: [], pageMoves: 0, triedBack: false }));
    showDocument(263);
    loadScripts();
    await vi.runAllTimersAsync();
    const state = (window as TestWindow).__siagesSiafiBatch!.readState()!;
    expect(state.results.map(result => [result.code, result.ok])).toEqual([['2026RP000263', true], ['2026RP000264', true]]);
    expect(opened).toEqual(['2026RP000264']);
  });

  it('pede a faixa quando o comando vem sem números e aparece na paleta com os argumentos', () => {
    const listeners = vi.spyOn(document, 'addEventListener');
    vi.stubGlobal('SiagesExtensionAuth', { getSession: async () => null });
    window.eval(readFileSync(extensionFixturePath('command-palette.js'), 'utf8'));
    paletteListeners = listeners.mock.calls;
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const input = document.querySelector<HTMLInputElement>('.suape-cp-input')!;
    fireEvent.input(input, { target: { value: 'prints 261 262' } });
    expect(document.querySelector('.suape-cp-list')).toHaveTextContent('Capturar liquidações em lote (prints)');
    fireEvent.input(input, { target: { value: 'prints' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const panel = document.getElementById('siages-siafi-prints')!;
    expect(panel).not.toHaveAttribute('hidden');
    expect(panel.querySelector('input[name="first"]')).not.toBeNull();
    expect(opened).toEqual([]);
  });
});
