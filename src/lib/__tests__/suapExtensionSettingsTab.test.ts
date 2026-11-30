// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

type MockTab = {
  id: number;
  url: string;
  windowId?: number;
  index?: number;
  active?: boolean;
};

type SetupOptions = {
  initialTabs?: MockTab[];
  supportsOpenPopup?: boolean;
  openPopupRejects?: boolean;
};

function setupBackground({
  initialTabs = [],
  supportsOpenPopup = true,
  openPopupRejects = false,
}: SetupOptions = {}) {
  const tabsState = initialTabs.map((tab) => ({ ...tab }));
  const values: Record<string, unknown> = {};
  const actionClickListeners: Array<(tab: MockTab) => Promise<void> | void> = [];
  const tabUpdatedListeners: Array<(tabId: number, changeInfo: { url?: string; status?: string }, tab?: MockTab) => void> = [];
  const tabActivatedListeners: Array<(activeInfo: { tabId: number; windowId: number }) => void> = [];
  const messageListeners: Array<(message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => boolean | undefined> = [];

  const setPopup = vi.fn(async () => undefined);
  const openPopup = supportsOpenPopup
    ? vi.fn(async () => {
        if (openPopupRejects) throw new Error('openPopup failed');
      })
    : undefined;

  const tabsCreate = vi.fn(async (props: { url: string; active?: boolean; windowId?: number; index?: number }) => {
    const created: MockTab = {
      id: 500 + tabsState.length,
      url: props.url,
      windowId: props.windowId ?? 1,
      index: props.index ?? tabsState.length,
      active: props.active ?? true,
    };
    tabsState.push(created);
    return created;
  });

  const tabsUpdate = vi.fn(async (tabId: number, updateProps: { active?: boolean; url?: string }) => {
    const target = tabsState.find((tab) => tab.id === tabId);
    if (target) Object.assign(target, updateProps);
    return target;
  });

  const tabsGet = vi.fn(async (tabId: number) => {
    const target = tabsState.find((tab) => tab.id === tabId);
    if (!target) throw new Error(`Tab ${tabId} not found`);
    return target;
  });

  const tabsQuery = vi.fn(async (query: { active?: boolean; currentWindow?: boolean; windowId?: number }) => {
    return tabsState.filter((tab) => {
      if (query?.active !== undefined && Boolean(tab.active) !== query.active) return false;
      if (query?.windowId !== undefined && tab.windowId !== query.windowId) return false;
      return true;
    });
  });

  const tabsSendMessage = vi.fn(async () => ({ ok: true }));
  const windowsUpdate = vi.fn(async () => ({}));

  const chromeApi = {
    runtime: {
      getURL: (path: string) => `chrome-extension://ext-id/${path}`,
      onMessage: { addListener: (listener: typeof messageListeners[number]) => messageListeners.push(listener) },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
    },
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: values[key] })),
        set: vi.fn(async (entries: Record<string, unknown>) => { Object.assign(values, entries); }),
        remove: vi.fn(async (key: string) => { delete values[key]; }),
      },
    },
    alarms: {
      get: vi.fn().mockResolvedValue(undefined),
      create: vi.fn(),
      onAlarm: { addListener: vi.fn() },
    },
    action: {
      setPopup,
      ...(openPopup ? { openPopup } : {}),
      onClicked: { addListener: (listener: typeof actionClickListeners[number]) => actionClickListeners.push(listener) },
    },
    tabs: {
      query: tabsQuery,
      get: tabsGet,
      create: tabsCreate,
      update: tabsUpdate,
      sendMessage: tabsSendMessage,
      onUpdated: { addListener: (listener: typeof tabUpdatedListeners[number]) => tabUpdatedListeners.push(listener) },
      onActivated: { addListener: (listener: typeof tabActivatedListeners[number]) => tabActivatedListeners.push(listener) },
      onRemoved: { addListener: vi.fn() },
    },
    windows: {
      update: windowsUpdate,
      onFocusChanged: { addListener: vi.fn() },
    },
  };

  const context: Record<string, unknown> = {};
  for (const file of ['scheduled-process-sync.js', 'rd-sync.js']) {
    new Function('globalThis', readFileSync(extensionFixturePath(file), 'utf8'))(context);
  }
  new Function('chrome', 'fetch', 'globalThis', readFileSync(extensionFixturePath('background.js'), 'utf8'))(
    chromeApi,
    vi.fn(),
    context,
  );

  return {
    tabsState,
    setPopup,
    openPopup,
    tabsCreate,
    tabsUpdate,
    tabsGet,
    tabsSendMessage,
    windowsUpdate,
    clickAction: (tab: MockTab) => actionClickListeners[0](tab),
    updateTab: (tabId: number, changeInfo: { url?: string; status?: string }, tab?: MockTab) =>
      tabUpdatedListeners.forEach((listener) => listener(tabId, changeInfo, tab)),
    activateTab: (tabId: number, windowId = 1) =>
      tabActivatedListeners.forEach((listener) => listener({ tabId, windowId })),
    sendMessage: (message: Record<string, unknown>, senderUrl: string) =>
      new Promise<Record<string, unknown>>((resolve) => {
        const keepOpen = messageListeners[0](message, { url: senderUrl }, (response) =>
          resolve(response as Record<string, unknown>),
        );
        if (!keepOpen) {
          // Já resolveu sincronamente pelo sendResponse
        }
      }),
  };
}

describe('worker da extensão: configurações em aba cheia e popup condicional do SIAFI', () => {
  it('abre a tela de configurações em nova aba ao clicar no ícone fora do SIAFI', async () => {
    const suapTab: MockTab = {
      id: 12,
      url: 'https://suap.ifrn.edu.br/processo_eletronico/processo/42/',
      windowId: 3,
      index: 4,
      active: true,
    };
    const bg = setupBackground({ initialTabs: [suapTab] });

    await bg.clickAction(suapTab);

    expect(bg.tabsCreate).toHaveBeenCalledWith({
      url: 'chrome-extension://ext-id/popup.html?mode=full&sourceTabId=12&sourceWindowId=3',
      active: true,
      windowId: 3,
      index: 5,
    });
  });

  it('reaproveita a aba de configurações já aberta sem recarregá-la e envia o novo contexto', async () => {
    const suapTab: MockTab = {
      id: 12,
      url: 'https://suap.ifrn.edu.br/processo_eletronico/processo/42/',
      windowId: 3,
      index: 4,
      active: true,
    };
    const nextDocTab: MockTab = {
      id: 15,
      url: 'https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/999/',
      windowId: 3,
      index: 6,
      active: true,
    };
    const bg = setupBackground({ initialTabs: [suapTab, nextDocTab] });

    await bg.clickAction(suapTab);
    expect(bg.tabsCreate).toHaveBeenCalledTimes(1);
    const createdTabId = bg.tabsState.find((tab) => tab.url.includes('popup.html'))!.id;

    await bg.clickAction(nextDocTab);

    expect(bg.tabsCreate).toHaveBeenCalledTimes(1);
    expect(bg.windowsUpdate).toHaveBeenCalledWith(3, { focused: true });
    expect(bg.tabsUpdate).toHaveBeenCalledWith(createdTabId, { active: true });
    expect(bg.tabsUpdate.mock.calls[0][1]).not.toHaveProperty('url');
    expect(bg.tabsSendMessage).toHaveBeenCalledWith(createdTabId, {
      source: 'siages-extension-settings',
      type: 'update-context',
      sourceTabId: 15,
      sourceWindowId: 3,
    });
  });

  it('ignora o clique quando o usuário já está na própria aba de configurações', async () => {
    const settingsTab: MockTab = {
      id: 99,
      url: 'chrome-extension://ext-id/popup.html?mode=full&sourceTabId=12',
      windowId: 3,
      index: 5,
      active: true,
    };
    const bg = setupBackground({ initialTabs: [settingsTab] });

    await bg.clickAction(settingsTab);

    expect(bg.tabsCreate).not.toHaveBeenCalled();
    expect(bg.tabsUpdate).not.toHaveBeenCalled();
    expect(bg.tabsSendMessage).not.toHaveBeenCalled();
  });

  it('ativa o popup flutuante no SIAFI e remove nas demais abas, com fallback ao clicar', async () => {
    const siafiTab: MockTab = {
      id: 21,
      url: 'https://siafi.tesouro.gov.br/siafi2026/',
      windowId: 2,
      index: 1,
      active: true,
    };
    const otherTab: MockTab = {
      id: 22,
      url: 'https://suap.ifrn.edu.br/',
      windowId: 2,
      index: 2,
      active: false,
    };
    const bg = setupBackground({ initialTabs: [siafiTab, otherTab] });

    await vi.waitFor(() => {
      expect(bg.setPopup).toHaveBeenCalledWith({ tabId: 21, popup: 'popup.html?mode=popup' });
      expect(bg.setPopup).toHaveBeenCalledWith({ tabId: 22, popup: '' });
    });

    bg.setPopup.mockClear();
    bg.updateTab(22, { url: 'https://siafi.tesouro.gov.br/siafi2026/novo' });
    await vi.waitFor(() =>
      expect(bg.setPopup).toHaveBeenCalledWith({ tabId: 22, popup: 'popup.html?mode=popup' }),
    );

    bg.activateTab(21, 2);
    await vi.waitFor(() =>
      expect(bg.setPopup).toHaveBeenCalledWith({ tabId: 21, popup: 'popup.html?mode=popup' }),
    );

    await bg.clickAction(siafiTab);
    expect(bg.openPopup).toHaveBeenCalledWith({ windowId: 2 });
    expect(bg.tabsCreate).not.toHaveBeenCalled();

    const bgFallback = setupBackground({ initialTabs: [siafiTab], openPopupRejects: true });
    await bgFallback.clickAction(siafiTab);
    expect(bgFallback.tabsCreate).toHaveBeenCalledWith({
      url: 'chrome-extension://ext-id/popup.html?mode=full&sourceTabId=21&sourceWindowId=2',
      active: true,
      windowId: 2,
      index: 2,
    });
  });

  it('expande do popup do SIAFI para aba cheia preservando seção e origem, e recusa origens externas', async () => {
    const siafiTab: MockTab = {
      id: 42,
      url: 'https://siafi.tesouro.gov.br/siafi2026/',
      windowId: 7,
      index: 3,
      active: true,
    };
    const bg = setupBackground({ initialTabs: [siafiTab] });

    const rejectedExternal = await bg.sendMessage(
      { source: 'siages-extension-settings', type: 'open-full-tab', sourceTabId: 42 },
      'https://evil.test/popup.html',
    );
    expect(rejectedExternal).toMatchObject({ ok: false });

    const rejectedOtherPath = await bg.sendMessage(
      { source: 'siages-extension-settings', type: 'open-full-tab', sourceTabId: 42 },
      'chrome-extension://ext-id/other.html',
    );
    expect(rejectedOtherPath).toMatchObject({ ok: false });
    expect(bg.tabsCreate).not.toHaveBeenCalled();

    const accepted = await bg.sendMessage(
      {
        source: 'siages-extension-settings',
        type: 'open-full-tab',
        sourceTabId: 42,
        section: 'templates-forwards',
      },
      'chrome-extension://ext-id/popup.html?mode=popup',
    );
    expect(accepted).toMatchObject({ ok: true, reused: false });
    expect(bg.tabsCreate).toHaveBeenCalledWith({
      url: 'chrome-extension://ext-id/popup.html?mode=full&sourceTabId=42&sourceWindowId=7&section=templates-forwards',
      active: true,
      windowId: 7,
      index: 4,
    });
  });
});
