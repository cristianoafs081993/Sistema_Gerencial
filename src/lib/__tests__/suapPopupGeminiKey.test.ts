import { readFileSync } from 'node:fs';
import { waitFor } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

const html = readFileSync(extensionFixturePath('popup.html'), 'utf8');
const script = readFileSync(extensionFixturePath('popup.js'), 'utf8');
const preferencesScript = readFileSync(extensionFixturePath('user-preferences.js'), 'utf8');
const minutaScript = readFileSync(extensionFixturePath('minuta-modelos.js'), 'utf8');
const geminiKeyScript = readFileSync(extensionFixturePath('gemini-key.js'), 'utf8');

const KEY = 'AIzaSyTesteDeChaveGemini1234567890abcd';

type KeyRow = { has_key: boolean; key_hint: string | null; uses_shared_key: boolean; enforced: boolean; required: boolean };

function openPopup({ googleStatus = 200, initial }: { googleStatus?: number; initial?: Partial<KeyRow> } = {}) {
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)![1];
  let row: KeyRow = { has_key: false, key_hint: null, uses_shared_key: false, enforced: true, required: true, ...initial };
  const saved: string[] = [];
  const respond = (body: unknown, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === null ? '' : JSON.stringify(body)),
    json: async () => body,
    headers: new Headers(),
  });
  const fetchMock = vi.fn(async (rawUrl: string, init: RequestInit = {}) => {
    const url = new URL(String(rawUrl));
    if (url.hostname === 'generativelanguage.googleapis.com') return respond({ models: [] }, googleStatus);
    if (url.pathname.endsWith('/rest/v1/rpc/ai_minha_chave_status')) return respond(row);
    if (url.pathname.endsWith('/rest/v1/rpc/ai_salvar_minha_chave')) {
      const body = JSON.parse(String(init.body));
      saved.push(body.p_api_key);
      row = { ...row, has_key: true, key_hint: body.p_api_key.slice(-4), required: false };
      return respond(row);
    }
    if (url.pathname.endsWith('/rest/v1/rpc/ai_apagar_minha_chave')) {
      row = { ...row, has_key: false, key_hint: null, required: true };
      return respond(row);
    }
    if (url.pathname.endsWith('/rest/v1/extension_minuta_modelos')) return respond([]);
    return respond({}, 404);
  });
  vi.stubGlobal('chrome', {
    runtime: { sendMessage: vi.fn(async () => ({ ok: true })) },
    storage: {
      sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}), remove: vi.fn() },
      onChanged: { addListener: vi.fn() },
    },
    tabs: { query: vi.fn().mockResolvedValue([{ id: 5, url: 'https://example.com' }]) },
  });
  vi.stubGlobal('SiagesExtensionAuth', {
    getSession: vi.fn().mockResolvedValue({ accessToken: 'tok', user: { email: 'pessoa@ifrn.edu.br' } }),
    getCampus: vi.fn().mockResolvedValue('158366'),
  });
  vi.stubGlobal('fetch', fetchMock);
  window.eval(preferencesScript);
  window.eval(minutaScript);
  window.eval(geminiKeyScript);
  new Function(script)();
  return { fetchMock, saved };
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const activeSection = () => document.querySelector('.view.is-active')?.getAttribute('data-section');

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it('cadastra, troca e apaga a chave do Gemini pelo menu da conta, sem guardar a chave na extensão', async () => {
  const { fetchMock, saved } = openPopup();
  await waitFor(() => expect(byId('gemini-key-panel').hidden).toBe(false));

  byId<HTMLButtonElement>('btn-open-gemini-key').click();
  expect(activeSection()).toBe('gemini-key');
  await waitFor(() => expect(byId('gemini-key-status').textContent).toContain('ainda não cadastrou'));
  expect(byId('btn-gemini-key-delete').hidden).toBe(true);

  // Formato inválido nem chega ao Google.
  byId<HTMLInputElement>('gemini-key-input').value = 'curta';
  byId<HTMLFormElement>('gemini-key-form').dispatchEvent(new Event('submit', { cancelable: true }));
  expect(byId('gemini-key-message').textContent).toContain('não parece uma chave');
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('generativelanguage'))).toBe(false);

  byId<HTMLInputElement>('gemini-key-input').value = `  ${KEY}  `;
  byId<HTMLFormElement>('gemini-key-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await waitFor(() => expect(byId('gemini-key-message').textContent).toBe('Chave salva. Ela termina em abcd.'));
  expect(saved).toEqual([KEY]);
  expect(byId<HTMLInputElement>('gemini-key-input').value).toBe('');
  expect(byId('gemini-key-status').textContent).toContain('terminada em abcd');
  expect(byId('btn-gemini-key-save').textContent).toBe('Trocar chave');

  // A chave vai ao Google só no cabeçalho, nunca na URL.
  const googleCall = fetchMock.mock.calls.find(([url]) => String(url).includes('generativelanguage'))!;
  expect(String(googleCall[0])).not.toContain(KEY);
  expect((googleCall[1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': KEY });
  // A RPC usa a sessão da extensão.
  const saveCall = fetchMock.mock.calls.find(([url]) => String(url).includes('ai_salvar_minha_chave'))!;
  expect((saveCall[1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  expect(JSON.stringify((chrome.storage.local.set as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(KEY);
  expect(JSON.stringify((chrome.storage.sync.set as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(KEY);

  // Apagar pede um segundo clique.
  const deleteButton = byId<HTMLButtonElement>('btn-gemini-key-delete');
  expect(deleteButton.hidden).toBe(false);
  deleteButton.click();
  expect(deleteButton.textContent).toBe('Confirmar: apagar a chave');
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('ai_apagar_minha_chave'))).toBe(false);
  deleteButton.click();
  await waitFor(() => expect(byId('gemini-key-message').textContent).toBe('Chave apagada.'));
  expect(deleteButton.hidden).toBe(true);
  expect(byId('gemini-key-status').textContent).toContain('ficam indisponíveis');
});

it('não salva quando o Google recusa a chave', async () => {
  const { saved } = openPopup({ googleStatus: 400 });
  await waitFor(() => expect(byId('gemini-key-panel').hidden).toBe(false));
  byId<HTMLButtonElement>('btn-open-gemini-key').click();
  byId<HTMLInputElement>('gemini-key-input').value = KEY;
  byId<HTMLFormElement>('gemini-key-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await waitFor(() => expect(byId('gemini-key-message').textContent).toContain('O Google recusou essa chave'));
  expect(saved).toEqual([]);
});

it('mostra quando a conta usa a chave institucional', async () => {
  openPopup({ initial: { uses_shared_key: true, required: false } });
  await waitFor(() => expect(byId('gemini-key-panel').hidden).toBe(false));
  byId<HTMLButtonElement>('btn-open-gemini-key').click();
  await waitFor(() => expect(byId('gemini-key-status').textContent).toContain('chave institucional'));
});
