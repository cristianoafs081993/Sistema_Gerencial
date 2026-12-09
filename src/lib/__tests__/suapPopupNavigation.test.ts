import { readFileSync } from 'node:fs';
import { waitFor } from '@testing-library/dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

const html = readFileSync(extensionFixturePath('popup.html'), 'utf8');
const script = readFileSync(extensionFixturePath('popup.js'), 'utf8');
const preferencesScript = readFileSync(extensionFixturePath('user-preferences.js'), 'utf8');
const SECTION_KEY = 'siages-popup-section';
const admin = { accessToken: 'test-token', user: { email: 'gestor@example.com', app_metadata: { role: 'superadmin' } } };
const user = { accessToken: 'test-token', user: { email: 'usuario@example.com' } };
type Session = typeof admin | typeof user | null;

const element = (id: string) => document.getElementById(id)!;
const navItem = (section: string) => document.querySelector(`.nav-item[data-section="${section}"]`) as HTMLButtonElement;
const activeViews = () => Array.from(document.querySelectorAll('.view.is-active')).map((view) => (view as HTMLElement).dataset.section);

type OpenPopupOptions = {
  tabUrl?: string;
  rdRunning?: boolean;
  withPreferences?: boolean;
  search?: string;
  tabsById?: Record<number, { id: number; url: string; windowId?: number }>;
  currentTab?: { id: number; url: string } | null;
  withTabsRemove?: boolean;
  onRuntimeSendMessage?: (message: unknown) => unknown;
};

function openPopup(
  session: Session,
  {
    tabUrl = 'https://example.com',
    rdRunning = false,
    withPreferences = false,
    search = '',
    tabsById = {},
    currentTab = null,
    withTabsRemove = true,
    onRuntimeSendMessage,
  }: OpenPopupOptions = {},
) {
  if (search) window.history.replaceState({}, '', `/${search.startsWith('?') ? search : `?${search}`}`);
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)![1];
  const listeners: Array<(changes: Record<string, unknown>, area: string) => void> = [];
  const runtimeMessageListeners: Array<(message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => unknown> = [];
  const auth = {
    getSession: vi.fn().mockResolvedValue(session),
    signOut: vi.fn().mockImplementation(async () => { auth.getSession.mockResolvedValue(null); }),
  };
  vi.stubGlobal('SiagesExtensionAuth', auth);
  const sendMessage = vi.fn((message: { type: string; scope?: string }, callback?: (response: unknown) => void) => {
    if (onRuntimeSendMessage) {
      const custom = onRuntimeSendMessage(message);
      if (custom !== undefined) {
        callback?.(custom);
        return Promise.resolve(custom);
      }
    }
    const response = message.type === 'get-status' && !message.scope && callback
      ? { ok: true, status: { nextRunAt: '2026-11-24T10:00:00Z', lastError: 'Faça login no SUAP.' } }
      : { ok: true, running: rdRunning, status: message.scope === 'all' ? { results: [], total: 44 } : null };
    callback?.(response);
    return Promise.resolve(response);
  });
  const tabsGet = vi.fn(async (tabId: number) => {
    const found = tabsById[tabId];
    if (!found) throw new Error(`Tab ${tabId} closed`);
    return found;
  });
  const tabsUpdate = vi.fn(async () => ({}));
  const tabsRemove = withTabsRemove ? vi.fn(async () => undefined) : undefined;
  const tabsGetCurrent = currentTab !== undefined ? vi.fn(async () => currentTab) : undefined;
  const windowsUpdate = vi.fn(async () => ({}));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      sendMessage,
      onMessage: { addListener: (listener: typeof runtimeMessageListeners[number]) => runtimeMessageListeners.push(listener) },
    },
    storage: {
      sync: { get: vi.fn().mockResolvedValue({}), set: vi.fn() },
      local: { get: vi.fn().mockResolvedValue({}), set: vi.fn(), remove: vi.fn() },
      onChanged: { addListener: (listener: typeof listeners[number]) => listeners.push(listener) },
    },
    tabs: {
      query: vi.fn().mockResolvedValue([{ id: 1, url: tabUrl, windowId: 1 }]),
      get: tabsGet,
      update: tabsUpdate,
      ...(tabsGetCurrent ? { getCurrent: tabsGetCurrent } : {}),
      ...(tabsRemove ? { remove: tabsRemove } : {}),
    },
    windows: {
      update: windowsUpdate,
    },
    scripting: { executeScript: vi.fn().mockResolvedValue([{ result: { unit: '' } }]) },
  });
  if (withPreferences) window.eval(preferencesScript);
  new Function(script)();
  return {
    auth,
    sendMessage,
    tabsGet,
    tabsUpdate,
    tabsRemove,
    windowsUpdate,
    emitRuntimeMessage: (message: unknown) =>
      runtimeMessageListeners.forEach((listener) => listener(message, {}, () => undefined)),
  };
}

beforeEach(() => localStorage.clear());
afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  window.history.replaceState({}, '', '/');
  delete document.documentElement.dataset.mode;
  document.title = '';
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

it('mostra uma seção por vez, sem item Conta na sidebar e começando em Atalhos de texto', async () => {
  openPopup(user, { withPreferences: true });
  await waitFor(() => expect(element('extension-auth-user').hidden).toBe(false));
  expect(document.querySelector('.nav-item[data-section="account"]')).toBeNull();
  expect(activeViews()).toEqual(['snippets']);
  expect(navItem('snippets').getAttribute('aria-current')).toBe('page');
  expect(element('header-account-presence').dataset.state).toBe('connected');
  expect(element('extension-auth-avatar').textContent).toBe('U');
  expect(element('extension-auth-user-name').textContent).toBe('usuario');
  await waitFor(() => expect(document.querySelector('[data-nav-badge="snippets"]')?.textContent).toBe('4'));

  navItem('process-panel').click();
  expect(activeViews()).toEqual(['process-panel']);
  expect(navItem('process-panel').getAttribute('aria-current')).toBe('page');
  expect(navItem('snippets').hasAttribute('aria-current')).toBe(false);
});

it('reabre a última seção escolhida e migra a chave antiga account para Atalhos de texto', async () => {
  localStorage.setItem(SECTION_KEY, 'account');
  openPopup(null);
  expect(activeViews()).toEqual(['snippets']);
  await waitFor(() => expect(element('extension-auth-form').hidden).toBe(false));
  expect(element('header-account-presence').dataset.state).toBe('disconnected');
  expect(activeViews()).toEqual(['snippets']);
});

it('esconde o menu de sincronização para quem não é superadmin e cai em Atalhos de texto', async () => {
  localStorage.setItem(SECTION_KEY, 'rds');
  openPopup(user);
  await waitFor(() => expect(element('extension-auth-user').hidden).toBe(false));
  expect(element('nav-sync-group').hidden).toBe(true);
  expect(activeViews()).toEqual(['snippets']);
});

it('restaura a seção de sincronização salva quando o superadmin é confirmado e sinaliza pendências no menu', async () => {
  localStorage.setItem(SECTION_KEY, 'rds');
  openPopup(admin, { rdRunning: true });
  await waitFor(() => expect(activeViews()).toEqual(['rds']));
  expect(element('nav-sync-group').hidden).toBe(false);
  expect(document.querySelector('[data-nav-badge="process-box"]')?.textContent).toBe('Aviso');
  await waitFor(() => expect(document.querySelector('[data-nav-badge="rds"]')?.textContent).toBe('Coletando'));
});

it('volta para Atalhos de texto e fecha o menu do usuário ao sair estando numa seção de sincronização', async () => {
  openPopup(admin);
  await waitFor(() => expect(element('nav-sync-group').hidden).toBe(false));
  navItem('plan').click();
  expect(activeViews()).toEqual(['plan']);
  element('btn-header-user-menu').click();
  expect(element('header-user-dropdown').hidden).toBe(false);
  element('btn-extension-sign-out').click();
  expect(element('header-user-dropdown').hidden).toBe(true);
  expect(element('nav-sync-group').hidden).toBe(true);
  expect(activeViews()).toEqual(['snippets']);
  expect(document.querySelector('[data-nav-badge="process-box"]')?.hasAttribute('hidden')).toBe(true);
});

it('abre direto no preenchimento de favorecidos quando a aba é do SIAFI, sem trocar a seção salva', async () => {
  localStorage.setItem(SECTION_KEY, 'snippets');
  openPopup(user, { tabUrl: 'https://siafi.tesouro.gov.br/siafi2026/' });
  await waitFor(() => expect(activeViews()).toEqual(['siafi']));
  expect(navItem('siafi').hidden).toBe(false);
  expect(localStorage.getItem(SECTION_KEY)).toBe('snippets');
});

it('expande e recolhe os submenus de Modelos e preenchimentos e lembra o subitem ativo', () => {
  openPopup(user, { withPreferences: true });
  const parent = element('nav-templates');
  const submenu = element('nav-templates-submenu');
  expect(parent.getAttribute('aria-expanded')).toBe('false');
  expect(submenu.hidden).toBe(true);

  parent.click();
  expect(parent.getAttribute('aria-expanded')).toBe('true');
  expect(submenu.hidden).toBe(false);

  navItem('templates-uploads').click();
  expect(activeViews()).toEqual(['templates-uploads']);
  expect(navItem('templates-uploads').getAttribute('aria-current')).toBe('page');
  expect(parent.classList.contains('is-parent-active')).toBe(true);
  expect(localStorage.getItem(SECTION_KEY)).toBe('templates-uploads');

  parent.click();
  expect(parent.getAttribute('aria-expanded')).toBe('false');
  expect(submenu.hidden).toBe(true);
  expect(parent.classList.contains('is-parent-active')).toBe(true);
});

it('reabre o submenu salvo e migra a chave antiga templates para Encaminhamentos', () => {
  localStorage.setItem(SECTION_KEY, 'templates');
  openPopup(user, { withPreferences: true });
  expect(activeViews()).toEqual(['templates-forwards']);
  expect(element('nav-templates').getAttribute('aria-expanded')).toBe('true');
  expect(element('nav-templates-submenu').hidden).toBe(false);
  expect(navItem('templates-forwards').getAttribute('aria-current')).toBe('page');
});

it('exibe cabeçalho igual ao sistema (sem filtro/busca, com selo Extensão e menu do usuário) e botão Fechar no modo tela cheia', async () => {
  openPopup(user, { search: '?mode=full&sourceTabId=42&sourceWindowId=7', withPreferences: true });
  await waitFor(() => expect(element('extension-auth-user').hidden).toBe(false));
  expect(document.documentElement.dataset.mode).toBe('full');
  expect(document.title).toBe('SIAGES — Configurações');
  expect(element('workspace-header').hidden).toBe(false);
  expect(element('btn-close-settings').hidden).toBe(false);
  expect(element('btn-expand-fullscreen').hidden).toBe(true);
  expect(document.querySelector('.brand-badge')?.textContent).toBe('Extensão');
  const brandLink = document.querySelector<HTMLAnchorElement>('a.brand-mark');
  expect(brandLink?.getAttribute('href')).toBe('https://www.siages.com.br');
  expect(brandLink?.getAttribute('target')).toBe('_blank');
  expect(document.querySelector('.sidebar-footer')).toBeNull();
  expect(element('workspace-header').querySelector('[aria-label*="busca" i], [aria-label*="filtro" i]')).toBeNull();
  expect(element('workspace-section-title').classList.contains('sr-only')).toBe(true);
  expect(element('workspace-section-title').textContent).toBe('Atalhos de texto');

  navItem('process-panel').click();
  expect(element('workspace-section-title').textContent).toBe('Painel do processo');
});

it('fecha a aba de configurações devolvendo o foco para a aba de origem e trata fallback/ausência da origem', async () => {
  const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined);
  const { windowsUpdate, tabsUpdate, tabsRemove } = openPopup(user, {
    search: '?mode=full&sourceTabId=42&sourceWindowId=7',
    tabsById: { 42: { id: 42, url: 'https://suap.ifrn.edu.br/processo/1/', windowId: 7 } },
    currentTab: { id: 99, url: 'chrome-extension://test/popup.html?mode=full&sourceTabId=42&sourceWindowId=7' },
  });

  element('btn-close-settings').click();
  await waitFor(() => expect(tabsRemove).toHaveBeenCalledWith(99));
  expect(windowsUpdate).toHaveBeenCalledWith(7, { focused: true });
  expect(tabsUpdate).toHaveBeenCalledWith(42, { active: true });
  expect(closeSpy).not.toHaveBeenCalled();

  const fallback = openPopup(user, {
    search: '?mode=full&sourceTabId=404',
    tabsById: {},
    currentTab: null,
    withTabsRemove: false,
  });
  element('btn-close-settings').click();
  await waitFor(() => expect(closeSpy).toHaveBeenCalledOnce());
  expect(fallback.tabsUpdate).not.toHaveBeenCalled();
  closeSpy.mockRestore();
});

it('entra em modo tela cheia automaticamente quando aberto como options_ui em aba', async () => {
  openPopup(user, {
    currentTab: { id: 88, url: 'chrome-extension://test/popup.html' },
  });
  await waitFor(() => expect(document.documentElement.dataset.mode).toBe('full'));
  expect(element('workspace-header').hidden).toBe(false);
  expect(element('btn-expand-fullscreen').hidden).toBe(true);
});

it('mostra botão de expandir no modo popup do SIAFI e abre aba cheia preservando a seção', async () => {
  const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined);
  const { sendMessage } = openPopup(user, {
    search: '?mode=popup',
    tabUrl: 'https://siafi.tesouro.gov.br/siafi2026/',
    onRuntimeSendMessage: (msg) =>
      (msg as { source?: string; type?: string })?.source === 'siages-extension-settings'
        ? { ok: true, tabId: 120 }
        : undefined,
  });
  expect(document.documentElement.dataset.mode).toBe('popup');
  expect(element('workspace-header').hidden).toBe(false);
  expect(element('btn-close-settings').hidden).toBe(true);
  expect(element('btn-expand-fullscreen').hidden).toBe(false);

  navItem('snippets').click();
  element('btn-expand-fullscreen').click();
  await waitFor(() =>
    expect(sendMessage).toHaveBeenCalledWith({
      source: 'siages-extension-settings',
      type: 'open-full-tab',
      sourceTabId: 1,
      section: 'snippets',
    }),
  );
  await waitFor(() => expect(closeSpy).toHaveBeenCalledOnce());
  closeSpy.mockRestore();
});

it('mantém a seção escolhida ao expandir de uma aba SIAFI sem perder Favorecidos SIAFI no menu', async () => {
  localStorage.setItem(SECTION_KEY, 'account');
  openPopup(user, {
    search: '?mode=full&sourceTabId=42&section=templates-forwards',
    withPreferences: true,
    tabsById: { 42: { id: 42, url: 'https://siafi.tesouro.gov.br/siafi2026/', windowId: 7 } },
  });

  await waitFor(() => expect(navItem('siafi').hidden).toBe(false));
  expect(activeViews()).toEqual(['templates-forwards']);
});

it('atualiza o contexto da aba aberta sem perder o rascunho digitado e atualiza origem de captura e fechamento', async () => {
  const { emitRuntimeMessage, tabsUpdate, windowsUpdate, tabsRemove } = openPopup(user, {
    search: '?mode=full&sourceTabId=42&sourceWindowId=7&section=templates-documents',
    withPreferences: true,
    tabsById: {
      42: { id: 42, url: 'https://example.com', windowId: 7 },
      77: { id: 77, url: 'https://suap.ifrn.edu.br/documento_eletronico/visualizar_documento/1026154/', windowId: 8 },
    },
    currentTab: { id: 99, url: 'chrome-extension://test/popup.html?mode=full&sourceTabId=42&sourceWindowId=7' },
  });

  element('btn-document-new').click();
  const shortcutInput = element('document-shortcut') as HTMLInputElement;
  shortcutInput.value = 'despliq';

  emitRuntimeMessage({
    source: 'siages-extension-settings',
    type: 'update-context',
    sourceTabId: 77,
    sourceWindowId: 8,
  });

  expect(shortcutInput.value).toBe('despliq');
  element('btn-document-template-capture').click();
  await waitFor(() =>
    expect((element('document-template-id') as HTMLInputElement).value).toBe('1026154'),
  );

  element('btn-close-settings').click();
  await waitFor(() => expect(tabsRemove).toHaveBeenCalledWith(99));
  expect(windowsUpdate).toHaveBeenCalledWith(8, { focused: true });
  expect(tabsUpdate).toHaveBeenCalledWith(77, { active: true });
});

it('inicia todas as seções diretamente nos cards, sem view-header nem badge antes dos painéis, preservando acessibilidade', () => {
  openPopup(admin, { withPreferences: true });

  expect(document.querySelectorAll('.view-header, .eyebrow, .view-description')).toHaveLength(0);
  expect(document.getElementById('extension-auth-badge')).toBeNull();

  const views = Array.from(document.querySelectorAll<HTMLElement>('.view[data-section]'));
  expect(views.length).toBeGreaterThanOrEqual(11);

  for (const view of views) {
    const labelledBy = view.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    const labelTarget = document.getElementById(labelledBy!);
    expect(labelTarget).not.toBeNull();
    if (labelTarget!.tagName === 'H2') {
      expect(labelTarget!.classList.contains('sr-only')).toBe(true);
    }

    const firstVisibleChild = Array.from(view.children).find(
      (child) => !child.classList.contains('sr-only'),
    );
    expect(firstVisibleChild).toBeDefined();
    expect(
      firstVisibleChild!.classList.contains('panel') || firstVisibleChild!.id === 'command-list',
    ).toBe(true);
  }
});
