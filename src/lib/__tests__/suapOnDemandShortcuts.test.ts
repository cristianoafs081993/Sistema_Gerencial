import { readFileSync } from 'node:fs';

import { fireEvent } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

// Carregamento híbrido dos atalhos (1.9.135): fora dos sites de trabalho só o gatilho leve
// (on-demand-shortcuts.js) entra na página; Ctrl+; e Alt+V pedem a injeção ao background.
const triggerScript = readFileSync(extensionFixturePath('on-demand-shortcuts.js'), 'utf8');
const clickHintsScript = readFileSync(extensionFixturePath('click-hints.js'), 'utf8');
const pasteScript = readFileSync(extensionFixturePath('process-paste-picker.js'), 'utf8');
const backgroundScript = readFileSync(extensionFixturePath('background.js'), 'utf8');

type PageWindow = Window & Record<string, unknown>;
type LoadRequest = { source: string; type: string; feature: string };
type ScriptDetails = { target: unknown; files?: string[]; func?: unknown };
type ScriptResult = Array<{ frameId?: number; result?: unknown }>;

const SOURCE = 'siages-on-demand-shortcuts';
const PAGE_GLOBALS = [
  '__siagesOnDemandShortcutsLoaded',
  '__suapeClickHintsLoaded',
  '__suapeClickHintsToggle',
  '__suapeClickHintsKeydownHandler',
  '__suapeProcessPastePickerLoaded',
  '__suapeProcessPastePicker',
  'chrome',
];
const cleanups: Array<() => void> = [];

// Avalia um content script e guarda os ouvintes que ele registra em document/window para removê-los
// ao fim do teste (os scripts reais nunca saem da página, mas aqui cada teste recomeça do zero).
function evalContentScript(source: string) {
  const documentSpy = vi.spyOn(document, 'addEventListener');
  const windowSpy = vi.spyOn(window, 'addEventListener');
  try {
    window.eval(source);
  } finally {
    for (const [type, listener, options] of documentSpy.mock.calls) {
      cleanups.push(() => document.removeEventListener(type, listener, options));
    }
    for (const [type, listener, options] of windowSpy.mock.calls) {
      cleanups.push(() => window.removeEventListener(type, listener, options));
    }
    documentSpy.mockRestore();
    windowSpy.mockRestore();
  }
}

function pressCtrlSemicolon(target: Element = document.body) {
  return fireEvent.keyDown(target, { key: ';', code: 'Semicolon', ctrlKey: true });
}

function pressAltV(target: Element = document.body) {
  return fireEvent.keyDown(target, { key: 'v', code: 'KeyV', altKey: true });
}

function hintsRoot() {
  return document.getElementById('suape-click-hints-root');
}

afterEach(() => {
  const page = window as unknown as PageWindow;
  if (hintsRoot() && !hintsRoot()?.hidden) (page.__suapeClickHintsToggle as (() => void) | undefined)?.();
  (page.__suapeProcessPastePicker as { closePicker?: () => void } | undefined)?.closePicker?.();
  while (cleanups.length) cleanups.pop()?.();
  for (const key of PAGE_GLOBALS) delete page[key];
  hintsRoot()?.remove();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('gatilho leve dos atalhos sob demanda (on-demand-shortcuts.js)', () => {
  it('Ctrl+; pede os atalhos de clique ao background, abre o modo e depois deixa a tecla com o recurso', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const requests: LoadRequest[] = [];
    let answer: ((response: unknown) => void) | undefined;
    (window as unknown as PageWindow).chrome = {
      runtime: {
        sendMessage: vi.fn((message: LoadRequest, callback: (response: unknown) => void) => {
          requests.push(message);
          answer = callback;
        }),
      },
    };
    evalContentScript(triggerScript);

    expect(pressCtrlSemicolon()).toBe(false);
    // Tecla repetida antes da resposta não pede outra injeção.
    expect(pressCtrlSemicolon()).toBe(false);
    expect(requests).toEqual([{ source: SOURCE, type: 'load-feature', feature: 'click-hints' }]);
    expect(hintsRoot()).toBeNull();

    // O background injeta click-hints.js neste frame e responde: o gatilho abre o modo.
    evalContentScript(clickHintsScript);
    answer?.({ ok: true });
    expect(hintsRoot()?.hidden).toBe(false);

    // Com o recurso carregado, Ctrl+; é dele (fecha o modo) e o gatilho não pede nada.
    pressCtrlSemicolon();
    expect(hintsRoot()?.hidden).toBe(true);
    expect(requests).toHaveLength(1);
  });

  it('Alt+V sem o comando do Chrome injeta o menu de colagem neste frame e abre no campo em foco', async () => {
    const requests: LoadRequest[] = [];
    (window as unknown as PageWindow).chrome = {
      runtime: {
        onMessage: { addListener: vi.fn() },
        sendMessage: vi.fn((message: Record<string, unknown>, callback?: (response: unknown) => void) => {
          if (message.source === SOURCE) {
            requests.push(message as LoadRequest);
            evalContentScript(pasteScript); // o background injetou o menu neste frame
            callback?.({ ok: true });
            return;
          }
          callback?.({ ok: true, processes: [] });
        }),
      },
    };
    evalContentScript(triggerScript);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    expect(pressAltV(input)).toBe(false);
    expect(requests).toEqual([{ source: SOURCE, type: 'load-feature', feature: 'process-paste' }]);
    await vi.waitFor(() => expect(document.getElementById('suape-paste-overlay')).not.toBeNull());

    // Carregado, o próprio menu trata o Alt+V (fecha) e o gatilho não volta a pedir.
    pressAltV((document.activeElement as Element | null) ?? document.body);
    expect(document.getElementById('suape-paste-overlay')).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it('não abre nada quando o background recusa, permite tentar de novo e ignora outras teclas', () => {
    const sendMessage = vi.fn((_message: unknown, callback: (response: unknown) => void) => callback({ ok: false }));
    (window as unknown as PageWindow).chrome = { runtime: { sendMessage } };
    evalContentScript(triggerScript);

    pressCtrlSemicolon();
    pressCtrlSemicolon();
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(hintsRoot()).toBeNull();

    // Teclas sem o modificador certo seguem para a página.
    expect(fireEvent.keyDown(document.body, { key: ';', code: 'Semicolon' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'v', code: 'KeyV' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'v', code: 'KeyV', altKey: true, ctrlKey: true })).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(2);

    // Extensão recarregada com a página aberta: o envio falha sem quebrar a página e a pessoa é avisada.
    sendMessage.mockImplementation(() => {
      throw new Error('Extension context invalidated.');
    });
    expect(() => pressAltV()).not.toThrow();
    const notice = document.getElementById('siages-stale-extension-notice');
    expect(notice?.textContent).toContain('Recarregue esta página (F5)');
    notice?.remove();
    sendMessage.mockImplementation((_message: unknown, callback: (response: unknown) => void) => callback({ ok: false }));
    pressAltV();
    expect(sendMessage).toHaveBeenCalledTimes(4);
  });
});

function loadBackground() {
  const commandListeners: Array<(command: string, tab?: { id: number; url?: string }) => Promise<void> | void> = [];
  const messageListeners: Array<(message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => unknown> = [];
  const tabsSendMessage = vi.fn((..._args: unknown[]) => undefined as unknown);
  const scriptingInsertCss = vi.fn(async (_details: ScriptDetails) => undefined);
  const scriptingExecuteScript = vi.fn(async (_details: ScriptDetails) => [] as ScriptResult);
  const chromeBg = {
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) } },
    runtime: {
      id: 'siages-extensao',
      onMessage: { addListener: (callback: typeof messageListeners[number]) => messageListeners.push(callback) },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
    },
    alarms: { create: vi.fn(), get: vi.fn().mockResolvedValue(undefined), onAlarm: { addListener: vi.fn() } },
    tabs: {
      query: vi.fn(async () => []),
      sendMessage: tabsSendMessage,
      update: vi.fn(async () => ({})),
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    scripting: { insertCSS: scriptingInsertCss, executeScript: scriptingExecuteScript },
    commands: { onCommand: { addListener: (callback: typeof commandListeners[number]) => commandListeners.push(callback) } },
  };
  const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => [], headers: { get: () => null } }));
  new Function('chrome', 'fetch', 'globalThis', backgroundScript)(chromeBg, fetchMock, {});

  function sendRuntimeMessage(message: unknown, sender: unknown) {
    return new Promise((resolve) => {
      let pending = false;
      for (const listener of messageListeners) {
        let answered = false;
        const keepOpen = listener(message, sender, (response) => {
          answered = true;
          resolve(response);
        });
        if (answered) return;
        if (keepOpen === true) pending = true;
      }
      if (!pending) resolve(undefined);
    });
  }

  // tabs.sendMessage(tabId, message, [options], callback): responde ao callback, com ou sem options.
  function answerTabMessages(respond: (tabId: number, options?: { frameId?: number }) => unknown) {
    tabsSendMessage.mockImplementation((...args: unknown[]) => {
      const callback = args.find((arg) => typeof arg === 'function') as ((response: unknown) => void) | undefined;
      const options = typeof args[2] === 'object' ? (args[2] as { frameId?: number }) : undefined;
      callback?.(respond(args[0] as number, options));
      return undefined;
    });
  }

  return { commandListeners, sendRuntimeMessage, answerTabMessages, tabsSendMessage, scriptingInsertCss, scriptingExecuteScript };
}

describe('injeção sob demanda dos atalhos no background.js', () => {
  const sender = {
    id: 'siages-extensao',
    tab: { id: 7, url: 'https://loja.example.com/' },
    frameId: 4,
    url: 'https://widget.example.org/formulario',
  };

  it('injeta Ctrl+; e Alt+V só no frame que pediu e recusa pedidos fora da regra', async () => {
    const bg = loadBackground();

    await expect(bg.sendRuntimeMessage({ source: SOURCE, type: 'load-feature', feature: 'click-hints' }, sender))
      .resolves.toEqual({ ok: true });
    expect(bg.scriptingInsertCss).toHaveBeenCalledWith({ target: { tabId: 7, frameIds: [4] }, files: ['click-hints.css'] });
    expect(bg.scriptingExecuteScript).toHaveBeenCalledWith({ target: { tabId: 7, frameIds: [4] }, files: ['click-hints.js'] });

    await expect(bg.sendRuntimeMessage({ source: SOURCE, type: 'load-feature', feature: 'process-paste' }, sender))
      .resolves.toEqual({ ok: true });
    expect(bg.scriptingInsertCss).toHaveBeenCalledWith({ target: { tabId: 7, frameIds: [4] }, files: ['process-paste-picker.css'] });
    expect(bg.scriptingExecuteScript).toHaveBeenCalledWith({
      target: { tabId: 7, frameIds: [4] },
      files: ['invoice-dedupe.js', 'process-paste-picker.js'],
    });

    const refused: Array<[unknown, unknown]> = [
      [{ source: SOURCE, type: 'load-feature', feature: 'constructor' }, sender],
      [{ source: SOURCE, type: 'load-feature', feature: 'command-palette' }, sender],
      [{ source: SOURCE, type: 'load-feature', feature: 'click-hints' }, { ...sender, url: 'https://sso.acesso.gov.br/login' }],
      [{ source: SOURCE, type: 'load-feature', feature: 'click-hints' }, { ...sender, url: 'chrome-extension://abc/popup.html' }],
      [{ source: SOURCE, type: 'load-feature', feature: 'click-hints' }, { ...sender, frameId: undefined }],
      [{ source: SOURCE, type: 'load-feature', feature: 'click-hints' }, { ...sender, id: 'outra-extensao' }],
    ];
    for (const [message, refusedSender] of refused) {
      await expect(bg.sendRuntimeMessage(message, refusedSender)).resolves.toMatchObject({ ok: false });
    }
    expect(bg.scriptingExecuteScript).toHaveBeenCalledTimes(2);
  });

  it('Alt+V pelo comando do Chrome usa o menu carregado ou injeta no frame do campo em foco', async () => {
    const bg = loadBackground();

    // Menu já carregado: um frame responde e nada é injetado.
    bg.answerTabMessages(() => ({ ok: true }));
    await bg.commandListeners[0]('open-process-paste', { id: 30, url: 'https://loja.example.com/' });
    expect(bg.tabsSendMessage).toHaveBeenCalledWith(30, { action: 'open-process-paste' }, expect.any(Function));
    expect(bg.scriptingExecuteScript).not.toHaveBeenCalled();

    // Sem menu: lê os frames, injeta só no que tem o campo em foco e reenvia a esse frame.
    let injected = false;
    bg.answerTabMessages(() => (injected ? { ok: true } : undefined));
    const frames = (focusedFrameId: number | null): ScriptResult => [
      { frameId: 0, result: { url: 'https://loja.example.com/', focused: focusedFrameId === 0 } },
      { frameId: 2, result: { url: 'https://pagamento.example.org/form', focused: focusedFrameId === 2 } },
      { frameId: 6, result: { url: 'https://sso.acesso.gov.br/', focused: focusedFrameId === 6 } },
    ];
    let focused: number | null = 2;
    bg.scriptingExecuteScript.mockImplementation(async (details: ScriptDetails) => {
      if (details.func) return frames(focused);
      injected = true;
      return [];
    });
    await bg.commandListeners[0]('open-process-paste', { id: 31, url: 'https://loja.example.com/' });
    expect(bg.scriptingExecuteScript).toHaveBeenCalledWith(expect.objectContaining({
      target: { tabId: 31, allFrames: true },
      func: expect.any(Function),
    }));
    expect(bg.scriptingInsertCss).toHaveBeenCalledWith({ target: { tabId: 31, frameIds: [2] }, files: ['process-paste-picker.css'] });
    expect(bg.scriptingExecuteScript).toHaveBeenLastCalledWith({
      target: { tabId: 31, frameIds: [2] },
      files: ['invoice-dedupe.js', 'process-paste-picker.js'],
    });
    expect(bg.tabsSendMessage).toHaveBeenLastCalledWith(31, { action: 'open-process-paste' }, { frameId: 2 }, expect.any(Function));

    // Nenhum frame com foco (janela fora de foco): o menu vai para o frame principal.
    injected = false;
    focused = null;
    await bg.commandListeners[0]('open-process-paste', { id: 32, url: 'https://loja.example.com/' });
    expect(bg.scriptingExecuteScript).toHaveBeenLastCalledWith({
      target: { tabId: 32, frameIds: [0] },
      files: ['invoice-dedupe.js', 'process-paste-picker.js'],
    });

    // O foco no gov.br de autenticação não leva o menu para lá.
    injected = false;
    focused = 6;
    await bg.commandListeners[0]('open-process-paste', { id: 33, url: 'https://loja.example.com/' });
    expect(bg.scriptingExecuteScript).toHaveBeenLastCalledWith({
      target: { tabId: 33, frameIds: [0] },
      files: ['invoice-dedupe.js', 'process-paste-picker.js'],
    });

    // Aba de autenticação gov.br ou página interna do navegador: nada é injetado.
    bg.scriptingExecuteScript.mockClear();
    injected = false;
    await bg.commandListeners[0]('open-process-paste', { id: 34, url: 'https://acesso.gov.br/login' });
    await bg.commandListeners[0]('open-process-paste', { id: 35, url: 'chrome://newtab/' });
    expect(bg.scriptingExecuteScript).not.toHaveBeenCalled();
  });
});
