import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

const SESSION_KEY = 'siages-extension-session';
const PENDING_KEY = 'siages-extension-suap-login-pending';
const STATUS_KEY = 'siages-extension-suap-login-status';
const BLOCK_KEY = 'siages-extension-site-session-blocked';
const SUPABASE_URL = 'https://mnqhwyrzhgykjlyyqodd.supabase.co';
const REDIRECT = 'https://www.siages.com.br/suap-callback';

type StorageValues = Record<string, unknown>;
type Listener = (message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => boolean | undefined;

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function loadBackground(values: StorageValues) {
  const messageListeners: Listener[] = [];
  const tabListeners: Array<(tabId: number, changeInfo: { url?: string }, tab: { url?: string }) => void> = [];
  const storage = {
    get: vi.fn(async (key: string) => ({ [key]: values[key] })),
    set: vi.fn(async (entries: StorageValues) => { Object.assign(values, entries); }),
    remove: vi.fn(async (key: string) => { delete values[key]; }),
  };
  const tabs = {
    create: vi.fn(async (_options: { url: string; active?: boolean }) => ({ id: 77 })),
    remove: vi.fn(async () => undefined),
    update: vi.fn(async () => undefined),
    query: vi.fn(async () => []),
    onUpdated: { addListener: (listener: (typeof tabListeners)[number]) => tabListeners.push(listener) },
  };
  const chromeApi = {
    storage: { local: storage },
    tabs,
    runtime: {
      id: 'extensao-siages',
      onMessage: { addListener: (listener: Listener) => messageListeners.push(listener) },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
    },
    alarms: { create: vi.fn(), get: vi.fn().mockResolvedValue(undefined), onAlarm: { addListener: vi.fn() } },
  };
  (window as typeof window & { chrome?: unknown }).chrome = chromeApi;
  const syncContext: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('scheduled-process-sync.js'), 'utf8'))(syncContext);
  new Function('chrome', 'fetch', 'globalThis', readFileSync(extensionFixturePath('background.js'), 'utf8'))(chromeApi, globalThis.fetch, syncContext);

  const send = (message: Record<string, unknown>, sender: unknown = {}) => new Promise<unknown>((resolve) => {
    const keepOpen = messageListeners[0](message, sender, resolve);
    if (keepOpen !== true) throw new Error('canal fechado');
  });
  return {
    tabs,
    values,
    send,
    sendRaw: (message: Record<string, unknown>, sender: unknown) => {
      let response: unknown;
      const keepOpen = messageListeners[0](message, sender, (value) => { response = value; });
      return { keepOpen, response };
    },
    navigateTab: (tabId: number, url: string) => tabListeners.forEach((listener) => listener(tabId, { url }, { url })),
  };
}

function okExchangeFetch(extra: Record<string, unknown> = {}) {
  return vi.fn(async (url: string, _init?: { body?: string; headers?: Record<string, string> }) => {
    if (url === `${SUPABASE_URL}/functions/v1/suap-token-exchange`) return jsonResponse({ hashed_token: 'hash-1', ...extra });
    if (url === `${SUPABASE_URL}/functions/v1/extension-session-handoff`) return jsonResponse({ hashed_token: 'hash-site' });
    if (url === `${SUPABASE_URL}/auth/v1/verify`) {
      return jsonResponse({ access_token: 'access-suap', refresh_token: 'refresh-suap', expires_in: 3600, user: { id: 'u1', email: 'a@ifrn.edu.br' } });
    }
    return jsonResponse({}, 200);
  });
}

afterEach(() => {
  delete (window as typeof window & { chrome?: unknown }).chrome;
  vi.unstubAllGlobals();
});

describe('login SUAP da extensão', () => {
  it('abre o SUAP com o retorno do site e um state ext: aleatório', async () => {
    vi.stubGlobal('fetch', okExchangeFetch());
    const background = loadBackground({});

    await expect(background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' })).resolves.toEqual({ ok: true, started: true });

    const url = new URL(background.tabs.create.mock.calls[0]![0].url);
    expect(url.origin + url.pathname).toBe('https://suap.ifrn.edu.br/o/authorize/');
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('state')).toMatch(/^ext:[0-9a-f]{32}$/);
    expect(background.values[PENDING_KEY]).toMatchObject({ state: url.searchParams.get('state') });
  });

  it('troca o código do retorno por uma sessão própria e fecha a aba', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' });
    const state = new URL(background.tabs.create.mock.calls[0]![0].url).searchParams.get('state');

    background.navigateTab(77, `${REDIRECT}?code=codigo-1&state=${state}`);

    await vi.waitFor(() => expect(background.values[SESSION_KEY]).toMatchObject({ accessToken: 'access-suap', refreshToken: 'refresh-suap' }));
    const exchangeCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/suap-token-exchange'));
    expect(JSON.parse(exchangeCall![1]!.body!)).toMatchObject({ code: 'codigo-1', redirectUri: REDIRECT, loginSupabase: true });
    const verifyCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/v1/verify'));
    expect(JSON.parse(verifyCall![1]!.body!)).toEqual({ type: 'magiclink', token_hash: 'hash-1' });
    expect(background.tabs.remove).toHaveBeenCalledWith(77);
    expect(background.values[PENDING_KEY]).toBeUndefined();
    await vi.waitFor(() => expect(background.values[STATUS_KEY]).toMatchObject({ phase: 'done' }));
  });

  it('ignora retorno com state diferente do iniciado e não reutiliza o state', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' });

    background.navigateTab(77, `${REDIRECT}?code=codigo-x&state=ext:forjado`);
    background.navigateTab(78, `${REDIRECT}?code=codigo-y&state=app:123`);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(fetchMock).not.toHaveBeenCalledWith(`${SUPABASE_URL}/functions/v1/suap-token-exchange`, expect.anything());
    expect(background.tabs.remove).not.toHaveBeenCalled();
    expect(background.values[SESSION_KEY]).toBeUndefined();
  });

  it('avisa o popup quando o SUAP nega o acesso', async () => {
    vi.stubGlobal('fetch', okExchangeFetch());
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' });
    const state = new URL(background.tabs.create.mock.calls[0]![0].url).searchParams.get('state');

    background.navigateTab(77, `${REDIRECT}?error=access_denied&state=${state}`);

    await vi.waitFor(() => expect(background.values[STATUS_KEY]).toMatchObject({ phase: 'error', message: 'O acesso foi negado no SUAP.' }));
    await expect(background.send({ source: 'siages-extension-auth', type: 'get-suap-login-status' }))
      .resolves.toMatchObject({ ok: true, status: { phase: 'error' } });
    expect(background.values[SESSION_KEY]).toBeUndefined();
  });

  it('mantém o login anterior válido quando o usuário clica em Entrar com SUAP duas vezes', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' }, { tab: { id: 10 } });
    const firstState = new URL(background.tabs.create.mock.calls[0]![0].url).searchParams.get('state');
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' }, { tab: { id: 10 } });

    background.navigateTab(77, `${REDIRECT}?code=codigo-primeiro&state=${firstState}`);

    await vi.waitFor(() => expect(background.values[SESSION_KEY]).toMatchObject({ accessToken: 'access-suap' }));
    expect(background.tabs.remove).toHaveBeenCalledWith(77);
    expect(background.tabs.update).toHaveBeenCalledWith(10, { active: true });
  });

  it('tenta fechar a aba novamente se chrome.tabs.remove falhar de forma transitória', async () => {
    vi.stubGlobal('fetch', okExchangeFetch());
    const background = loadBackground({});
    background.tabs.remove
      .mockRejectedValueOnce(new Error('Tabs cannot be edited right now'))
      .mockResolvedValueOnce(undefined);
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' });
    const state = new URL(background.tabs.create.mock.calls[0]![0].url).searchParams.get('state');

    background.navigateTab(77, `${REDIRECT}?code=codigo-retry&state=${state}`);

    await vi.waitFor(() => expect(background.tabs.remove).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(background.tabs.remove).toHaveBeenNthCalledWith(1, 77);
    expect(background.tabs.remove).toHaveBeenNthCalledWith(2, 77);
  });

  it('conclui o login e fecha a aba pelo fallback do content script quando onUpdated não capturou', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-in-suap' }, { tab: { id: 12 } });
    const state = new URL(background.tabs.create.mock.calls[0]![0].url).searchParams.get('state');
    const callbackUrl = `${REDIRECT}?code=codigo-fallback&state=${state}`;

    const result = await background.send(
      { source: 'siages-site-session', type: 'suap-callback', url: callbackUrl },
      { id: 'extensao-siages', url: callbackUrl, tab: { id: 88, url: callbackUrl } },
    );

    expect(result).toMatchObject({ ok: true, handled: true, loginOk: true });
    expect(background.values[SESSION_KEY]).toMatchObject({ accessToken: 'access-suap' });
    expect(background.tabs.remove).toHaveBeenCalledWith(88);

    // Segunda chamada com o mesmo state já processado apenas garante o fechamento da aba sem reenviar o código.
    background.tabs.remove.mockClear();
    const repeat = await background.send(
      { source: 'siages-site-session', type: 'suap-callback', url: callbackUrl },
      { id: 'extensao-siages', url: callbackUrl, tab: { id: 88, url: callbackUrl } },
    );
    expect(repeat).toMatchObject({ ok: true, handled: true, alreadyHandled: true, loginOk: true });
    expect(background.tabs.remove).toHaveBeenCalledWith(88);
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/suap-token-exchange'))).toHaveLength(1);
  });

  it('informa retorno expirado no fallback sem trocar código forjado ou de sessão antiga', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    const staleUrl = `${REDIRECT}?code=codigo-antigo&state=ext:00000000000000000000000000000000`;

    const result = await background.send(
      { source: 'siages-site-session', type: 'suap-callback', url: staleUrl },
      { id: 'extensao-siages', url: staleUrl, tab: { id: 91, url: staleUrl } },
    );

    expect(result).toMatchObject({ ok: true, handled: false, reason: 'expired' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(background.tabs.remove).not.toHaveBeenCalled();
  });

  it('siages-session-bridge encaminha /suap-callback?state=ext: ao background e repassa o status para a página', () => {
    const sendMessage = vi.fn((message: Record<string, unknown>, callback?: (response: unknown) => void) => {
      if (message.type === 'suap-callback') {
        callback?.({ ok: true, handled: true, loginOk: true, message: 'Você entrou pelo SUAP.' });
      }
    });
    const postMessageSpy = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
    (window as typeof window & { chrome?: unknown }).chrome = { runtime: { sendMessage } };

    window.history.pushState({}, '', '/suap-callback?code=abc&state=ext:deadbeef');
    try {
      new Function(readFileSync(extensionFixturePath('siages-session-bridge.js'), 'utf8'))();

      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'siages-site-session', type: 'suap-callback', url: window.location.href }),
        expect.any(Function),
      );
      expect(postMessageSpy).toHaveBeenCalledWith(
        { source: 'siages-extension-suap-callback', status: 'done', message: 'Você entrou pelo SUAP.' },
        window.location.origin,
      );

      postMessageSpy.mockClear();
      window.dispatchEvent(new MessageEvent('message', {
        origin: window.location.origin,
        source: window,
        data: { source: 'siages-extension-suap-callback-ready' },
      }));
      expect(postMessageSpy).toHaveBeenCalledWith(
        { source: 'siages-extension-suap-callback', status: 'done', message: 'Você entrou pelo SUAP.' },
        window.location.origin,
      );
    } finally {
      postMessageSpy.mockRestore();
      window.history.pushState({}, '', '/');
    }
  });
});

describe('sessão do site aproveitada pela extensão', () => {
  const siteSender = { id: 'extensao-siages', url: 'https://www.siages.com.br/dashboard' };
  const siteJwt = 'header.payload.signature';

  it('pede uma sessão própria ao servidor quando a extensão está sem sessão', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});

    await expect(background.send({ source: 'siages-site-session', type: 'site-session', accessToken: siteJwt }, siteSender))
      .resolves.toEqual({ ok: true, adopted: true });

    const handoffCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/extension-session-handoff'));
    expect(handoffCall![1]!.headers!.Authorization).toBe(`Bearer ${siteJwt}`);
    expect(background.values[SESSION_KEY]).toMatchObject({ accessToken: 'access-suap', refreshToken: 'refresh-suap' });
    expect(JSON.stringify(background.values[SESSION_KEY])).not.toContain(siteJwt);
  });

  it('não troca uma sessão que a extensão já tem', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const existing = { accessToken: 'atual', refreshToken: 'refresh-atual', expiresAt: Date.now() / 1000 + 3600 };
    const background = loadBackground({ [SESSION_KEY]: existing });

    await expect(background.send({ source: 'siages-site-session', type: 'site-session', accessToken: siteJwt }, siteSender))
      .resolves.toEqual({ ok: true, adopted: false, reason: 'has-session' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(background.values[SESSION_KEY]).toEqual(existing);
  });

  it('respeita o Sair da extensão até um novo login feito de propósito', async () => {
    const fetchMock = okExchangeFetch();
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground({});
    await background.send({ source: 'siages-extension-auth', type: 'sign-out' });

    await expect(background.send({ source: 'siages-site-session', type: 'site-session', accessToken: siteJwt }, siteSender))
      .resolves.toEqual({ ok: true, adopted: false, reason: 'signed-out' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(background.values[BLOCK_KEY]).toBe(true);
  });

  it('recusa a oferta vinda de outra origem', () => {
    vi.stubGlobal('fetch', okExchangeFetch());
    const background = loadBackground({});

    const { keepOpen, response } = background.sendRaw(
      { source: 'siages-site-session', type: 'site-session', accessToken: siteJwt },
      { id: 'extensao-siages', url: 'https://www.siages.com.br.evil.example/' },
    );
    expect(keepOpen).toBeUndefined();
    expect(response).toEqual({ ok: false, error: 'Origem não autorizada.' });
  });
});
