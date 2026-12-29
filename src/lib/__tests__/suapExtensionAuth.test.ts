import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

const SESSION_KEY = 'siages-extension-session';
const AUTH_SOURCE = 'siages-extension-auth';
const PROCESS_SYNC_SOURCE = 'siages-extension-process-box-sync';

type StorageValues = Record<string, unknown>;

function loadBackground(values: StorageValues) {
  const messageListeners: Array<(message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => boolean | undefined> = [];
  const alarmListeners: Array<(alarm: { name: string }) => void> = [];
  const storage = {
    get: vi.fn(async (key: string) => ({ [key]: values[key] })),
    set: vi.fn(async (entries: StorageValues) => { Object.assign(values, entries); }),
    remove: vi.fn(async (key: string) => { delete values[key]; }),
  };
  const chromeApi = {
    storage: { local: storage },
    runtime: {
      onMessage: { addListener: (listener: (message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => boolean | undefined) => messageListeners.push(listener) },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
    },
    alarms: {
      create: vi.fn(),
      get: vi.fn().mockResolvedValue(undefined),
      onAlarm: { addListener: (listener: (alarm: { name: string }) => void) => alarmListeners.push(listener) },
    },
  };
  (window as typeof window & { chrome?: unknown }).chrome = chromeApi;
  const syncContext: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('scheduled-process-sync.js'), 'utf8'))(syncContext);
  new Function('chrome', 'fetch', 'globalThis', readFileSync(extensionFixturePath('background.js'), 'utf8'))(chromeApi, globalThis.fetch, syncContext);

  return {
    storage,
    alarms: chromeApi.alarms,
    send: (message: { type: string }, source = AUTH_SOURCE) => new Promise<unknown>((resolve) => {
      const keepChannelOpen = messageListeners[0](
        { source, ...message },
        {},
        resolve,
      );
      expect(keepChannelOpen).toBe(true);
    }),
    alarmListeners,
  };
}

afterEach(() => {
  delete (window as typeof window & { chrome?: unknown }).chrome;
  vi.unstubAllGlobals();
});

describe('autenticação persistente da extensão', () => {
  it('recria o alarme de renovação quando o worker acorda sem ele', async () => {
    const values: StorageValues = {
      [SESSION_KEY]: { accessToken: 'ainda-valido', refreshToken: 'refresh', expiresAt: Date.now() / 1000 + 3600 },
    };
    const background = loadBackground(values);

    await background.send({ type: 'get-session' });
    expect(background.alarms.create).toHaveBeenCalledWith('siages-extension-session-refresh', { periodInMinutes: 15 });
    await vi.waitFor(() => expect(background.alarms.create).toHaveBeenCalledWith(
      'siages-extension-process-box-sync',
      expect.objectContaining({ when: expect.any(Number) }),
    ));
  });

  it('expõe estado do agendamento à extensão sem exigir autenticação na consulta', async () => {
    const background = loadBackground({});

    await expect(background.send({ type: 'get-status' }, PROCESS_SYNC_SOURCE)).resolves.toMatchObject({
      ok: true,
      status: {
        phase: 'idle',
        nextRunAt: expect.any(String),
      },
    });
  });

  it('serializa renovações concorrentes e salva o refresh token mais recente', async () => {
    const values: StorageValues = {
      [SESSION_KEY]: { accessToken: 'expirado', refreshToken: 'refresh-antigo', expiresAt: 1 },
    };
    let releaseRefresh!: (response: unknown) => void;
    const fetchMock = vi.fn(() => new Promise((resolve) => { releaseRefresh = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground(values);

    const first = background.send({ type: 'get-session' });
    const second = background.send({ type: 'get-session' });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    releaseRefresh({
      ok: true,
      json: async () => ({ access_token: 'novo-access', refresh_token: 'novo-refresh', expires_in: 3600 }),
    });
    const responses = await Promise.all([first, second]);

    expect(responses).toEqual([
      { ok: true, session: expect.objectContaining({ accessToken: 'novo-access' }) },
      { ok: true, session: expect.objectContaining({ accessToken: 'novo-access' }) },
    ]);
    expect(values[SESSION_KEY]).toEqual(expect.objectContaining({ accessToken: 'novo-access', refreshToken: 'novo-refresh' }));
    expect((responses[0] as { session: Record<string, unknown> }).session).not.toHaveProperty('refreshToken');
  });

  it('preserva a sessão quando a renovação falha e só a remove no logout explícito', async () => {
    const storedSession = { accessToken: 'expirado', refreshToken: 'refresh-preservado', expiresAt: 1 };
    const values: StorageValues = { [SESSION_KEY]: storedSession };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }));
    const background = loadBackground(values);

    const failedRefresh = await background.send({ type: 'get-session' });
    expect(failedRefresh).toEqual({ ok: false, error: expect.stringContaining('continua salva') });
    expect(values[SESSION_KEY]).toEqual(storedSession);
    expect(background.storage.remove).not.toHaveBeenCalled();

    await expect(background.send({ type: 'sign-out' })).resolves.toEqual({ ok: true, session: null });
    expect(values[SESSION_KEY]).toBeUndefined();
    expect(background.storage.remove).toHaveBeenCalledWith(SESSION_KEY);
  });

  it('não recria a sessão se o usuário clicar em Sair durante uma renovação', async () => {
    const values: StorageValues = {
      [SESSION_KEY]: { accessToken: 'expirado', refreshToken: 'refresh-antigo', expiresAt: 1 },
    };
    let releaseRefresh!: (response: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { releaseRefresh = resolve; })));
    const background = loadBackground(values);

    const refreshing = background.send({ type: 'get-session' });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await expect(background.send({ type: 'sign-out' })).resolves.toEqual({ ok: true, session: null });

    releaseRefresh({ ok: true, json: async () => ({ access_token: 'late-access', refresh_token: 'late-refresh', expires_in: 3600 }) });
    await expect(refreshing).resolves.toEqual({ ok: true, session: null });
    expect(values[SESSION_KEY]).toBeUndefined();
  });

  it('remove a sessão somente quando o Supabase confirma que o refresh token foi revogado', async () => {
    const values: StorageValues = {
      [SESSION_KEY]: { accessToken: 'expirado', refreshToken: 'revogado', expiresAt: 1 },
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: 'refresh_token_already_used' }),
    }));
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-session' })).resolves.toEqual({
      ok: false,
      error: expect.stringContaining('encerrada pelo SIAGES'),
    });
    expect(values[SESSION_KEY]).toBeUndefined();
  });

  it.each(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired'])(
    'reconhece o error_code real do Supabase (%s) e permite entrar novamente', async (errorCode) => {
      const values: StorageValues = {
        [SESSION_KEY]: { accessToken: 'expirado', refreshToken: 'invalido', expiresAt: 1 },
      };
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false, status: 400,
        json: async () => ({ code: 400, error: 'invalid_request', error_code: errorCode, msg: 'Invalid Refresh Token' }),
      });
      vi.stubGlobal('fetch', fetchMock);
      const background = loadBackground(values);

      await expect(background.send({ type: 'get-session' })).resolves.toEqual({
        ok: false, error: expect.stringContaining('Abra o popup da extensão e entre novamente'),
      });
      expect(values[SESSION_KEY]).toBeUndefined();
      await expect(background.send({ type: 'get-session' })).resolves.toEqual({ ok: true, session: null });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each([429, 503])('preserva a sessão e informa HTTP %s em falha temporária', async (status) => {
    const session = { accessToken: 'expirado', refreshToken: 'preservado', expiresAt: 1 };
    const values: StorageValues = { [SESSION_KEY]: session };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({ code: status }) }));
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-session' })).resolves.toEqual({
      ok: false, error: expect.stringContaining(`HTTP ${status}`),
    });
    expect(values[SESSION_KEY]).toEqual(session);
    expect(background.storage.remove).not.toHaveBeenCalled();
  });

  it('trata o payload REST real e aceita novo login após descartar a sessão inválida', async () => {
    const values: StorageValues = {
      [SESSION_KEY]: { accessToken: 'expirado', refreshToken: 'inexistente', expiresAt: 1 },
    };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'novo-login', refresh_token: 'novo-refresh', expires_in: 3600 }) }));
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('entre novamente') });
    const signIn = { type: 'sign-in', email: 'teste@example.com', password: 'senha-fixture' };
    await expect(background.send(signIn)).resolves.toMatchObject({ ok: true, session: { accessToken: 'novo-login' } });
    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: true, session: { accessToken: 'novo-login' } });
    expect(values[SESSION_KEY]).toMatchObject({ refreshToken: 'novo-refresh' });
  });

  it('mantém a sessão após falha de rede e consegue renová-la depois', async () => {
    const session = { accessToken: 'expirado', refreshToken: 'preservado', expiresAt: 1 };
    const values: StorageValues = { [SESSION_KEY]: session };
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'renovado', refresh_token: 'novo-refresh', expires_in: 3600 }) }));
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: false });
    expect(values[SESSION_KEY]).toEqual(session);
    expect(background.storage.remove).not.toHaveBeenCalled();
    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: true, session: { accessToken: 'renovado' } });
  });

  it('reutiliza o acesso ainda válido e renova na próxima tentativa após falha temporária', async () => {
    const session = { accessToken: 'ainda-valido', refreshToken: 'preservado', expiresAt: Date.now() / 1000 + 600 };
    const values: StorageValues = { [SESSION_KEY]: session };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'renovado', refresh_token: 'novo-refresh', expires_in: 3600 }) }));
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: true, session: { accessToken: 'ainda-valido' } });
    expect(values[SESSION_KEY]).toEqual(session);
    await expect(background.send({ type: 'get-session' })).resolves.toMatchObject({ ok: true, session: { accessToken: 'renovado' } });
    expect(values[SESSION_KEY]).toMatchObject({ refreshToken: 'novo-refresh' });
  });

  it('consulta e atualiza o campus (UASG) vinculado ao usuário na extensão', async () => {
    const userId = '2f4513d7-af42-4270-beb4-1f854cdc4b5e';
    const session = {
      accessToken: 'token-valido',
      refreshToken: 'refresh-valido',
      expiresAt: Date.now() / 1000 + 3600,
      user: { id: userId, email: 'servidor@ifrn.edu.br' },
    };
    const values: StorageValues = { [SESSION_KEY]: session };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify([{ campus_uasg: '158366' }]) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify('158370') });
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground(values);

    await expect(background.send({ type: 'get-campus' })).resolves.toEqual({
      ok: true,
      campusUasg: '158366',
    });
    expect(values['siages-user-campus-uasg']).toBe('158366');

    await expect(background.send({ type: 'set-campus', campusUasg: '158370' } as unknown as { type: string })).resolves.toEqual({
      ok: true,
      campusUasg: '158370',
    });
    expect(values['siages-user-campus-uasg']).toBe('158370');
    expect(values[SESSION_KEY]).toMatchObject({ campusUasg: '158370' });
  });

  it('nao aplica fallback silencioso para 158366 sem campus salvo e adapta /atpub e atalho da sigla ao escolher o campus', async () => {
    const userId = '2f4513d7-af42-4270-beb4-1f854cdc4b5e';
    const session = {
      accessToken: 'token-valido',
      refreshToken: 'refresh-valido',
      expiresAt: Date.now() / 1000 + 3600,
      user: { id: userId, email: 'servidor.mo@ifrn.edu.br' },
    };
    const values: StorageValues = { [SESSION_KEY]: session };
    const syncValues: Record<string, unknown> = {
      'siages-snippets': {
        '/ifrn': 'Instituto Federal de Educação, Ciência e Tecnologia do Rio Grande do Norte',
        '/cn': 'Currais Novos',
        '/atpub': 'Atenciosamente, servidor público do IFRN – Campus Currais Novos',
      },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify([]) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify('158365') });
    vi.stubGlobal('fetch', fetchMock);
    const background = loadBackground(values);
    (chrome.storage as unknown as { sync: unknown }).sync = {
      get: vi.fn(async (key: string) => ({ [key]: syncValues[key] })),
      set: vi.fn(async (patch: Record<string, unknown>) => { Object.assign(syncValues, patch); }),
    };

    await expect(background.send({ type: 'get-campus' })).resolves.toEqual({ ok: true, campusUasg: '' });
    expect(values['siages-user-campus-uasg']).toBeUndefined();

    await expect(background.send({ type: 'set-campus', campusUasg: '158365' } as unknown as { type: string })).resolves.toEqual({
      ok: true,
      campusUasg: '158365',
    });
    expect(syncValues['siages-snippets']).toMatchObject({
      '/mo': 'Mossoró',
      '/atpub': 'Atenciosamente, servidor público do IFRN – Campus Mossoró',
    });
    expect((syncValues['siages-snippets'] as Record<string, string>)['/cn']).toBeUndefined();
  });
});
