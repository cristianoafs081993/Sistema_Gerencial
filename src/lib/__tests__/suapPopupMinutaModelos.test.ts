import { readFileSync } from 'node:fs';
import { waitFor } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { extensionFixturePath } from '@/test/extensionFixtures';

const html = readFileSync(extensionFixturePath('popup.html'), 'utf8');
const script = readFileSync(extensionFixturePath('popup.js'), 'utf8');
const preferencesScript = readFileSync(extensionFixturePath('user-preferences.js'), 'utf8');
const minutaScript = readFileSync(extensionFixturePath('minuta-modelos.js'), 'utf8');

type Row = { id: string; nome: string; texto: string };

function openPopup(initial: Row[], session: unknown = { accessToken: 'tok', user: { email: 'x@y' } }) {
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)![1];
  let rows = [...initial];
  const rest = vi.fn(async (rawUrl: string, init: RequestInit = {}) => {
    const url = new URL(String(rawUrl));
    const respond = (body: unknown) => ({ ok: true, status: 200, text: async () => (body === null ? '' : JSON.stringify(body)), json: async () => body, headers: new Headers() });
    if (!url.pathname.endsWith('/rest/v1/extension_minuta_modelos')) return { ok: false, status: 404, text: async () => '', json: async () => ({}), headers: new Headers() };
    const method = init.method || 'GET';
    const id = url.searchParams.get('id')?.replace('eq.', '');
    if (method === 'GET') return respond(rows);
    if (method === 'POST') {
      const row = { id: `m${rows.length + 1}`, ...JSON.parse(String(init.body)) };
      rows.push(row);
      return respond([row]);
    }
    if (method === 'PATCH') {
      rows = rows.map((r) => (r.id === id ? { ...r, ...JSON.parse(String(init.body)) } : r));
      return respond(rows.filter((r) => r.id === id));
    }
    if (method === 'DELETE') {
      rows = rows.filter((r) => r.id !== id);
      return respond(null);
    }
    return respond(null);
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
  vi.stubGlobal('SiagesExtensionAuth', { getSession: vi.fn().mockResolvedValue(session) });
  vi.stubGlobal('fetch', rest);
  window.eval(preferencesScript);
  window.eval(minutaScript);
  new Function(script)();
  return { rest, rows: () => rows };
}

const names = () => Array.from(document.querySelectorAll('#minuta-list .shortcut-name')).map((el) => el.textContent);
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

it('lista, cria, edita e exclui modelos de minuta de contrato na conta do SIAGES', async () => {
  const { rows } = openPopup([{ id: 'a', nome: 'Contrato CN', texto: 'Contrato com {contratada}' }]);
  byId<HTMLButtonElement>('nav-siages-models').click();
  expect(byId('siages-models-panel').classList.contains('is-active')).toBe(true);
  await waitFor(() => expect(names()).toEqual(['Contrato CN']));

  // Novo modelo começa com o texto padrão; a variável entra na posição do cursor.
  byId<HTMLButtonElement>('btn-minuta-new').click();
  expect(byId('minuta-editor').hidden).toBe(false);
  const texto = byId<HTMLTextAreaElement>('minuta-texto');
  expect(texto.value).toContain('TERMO DE CONTRATO Nº {numero_contrato}');
  texto.value = 'Empresa: ';
  texto.setSelectionRange(9, 9);
  const chip = Array.from(document.querySelectorAll<HTMLButtonElement>('#minuta-variables .variable-chip')).find((el) => el.textContent === '{cnpj}')!;
  expect(chip.draggable).toBe(true);
  chip.click();
  expect(texto.value).toBe('Empresa: {cnpj}');
  byId<HTMLInputElement>('minuta-nome').value = 'Serviço continuado';
  byId<HTMLInputElement>('minuta-suap-id').value = '1234567';
  byId<HTMLFormElement>('minuta-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await waitFor(() => expect(names()).toEqual(['Contrato CN', 'Serviço continuado']));
  expect(rows()[1]).toMatchObject({ tipo: 'contrato', nome: 'Serviço continuado', texto: 'Empresa: {cnpj}', suap_modelo_id: '1234567' });
  expect(document.querySelectorAll('#minuta-list .shortcut-meta')[1].textContent).toContain('SUAP #1234567');
  expect(byId('minuta-editor').hidden).toBe(true);

  // Editar avisa sobre variável desconhecida.
  (document.querySelector('[aria-label="Editar contrato"]') as HTMLButtonElement).click();
  expect(byId<HTMLInputElement>('minuta-nome').value).toBe('Contrato CN');
  expect(byId<HTMLInputElement>('minuta-suap-id').value).toBe('');
  byId<HTMLInputElement>('minuta-suap-id').value = '12a';
  byId<HTMLFormElement>('minuta-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await waitFor(() => expect(byId('minuta-form-message').textContent).toContain('só números'));
  byId<HTMLInputElement>('minuta-suap-id').value = '';
  byId<HTMLTextAreaElement>('minuta-texto').value = 'Contrato com {contratadaa}';
  byId<HTMLFormElement>('minuta-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await waitFor(() => expect(byId('minuta-message').textContent).toContain('{contratadaa} não é variável'));
  expect(rows()[0].texto).toBe('Contrato com {contratadaa}');

  (document.querySelector('[aria-label="Excluir contrato"]') as HTMLButtonElement).click();
  await waitFor(() => expect(names()).toEqual(['Serviço continuado']));
});

it('sem sessão, pede para entrar no SIAGES', async () => {
  openPopup([], null);
  await waitFor(() => expect(byId('minuta-list').textContent).toContain('Entre no SIAGES'));
});
