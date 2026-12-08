import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  GEMINI_KEY_DEFAULT_MESSAGE,
  GEMINI_KEY_DIALOG_EVENT,
  GEMINI_KEY_REQUIRED_CODE,
  GEMINI_KEY_REQUIRED_EVENT,
  announceGeminiKeyRequired,
  createGeminiKeyAwareFetch,
  isGeminiKeyRequiredPayload,
  openGeminiKeyDialog,
  readGeminiKeyRequired,
  resetGeminiKeyAnnouncementsForTests,
} from '@/lib/geminiKeyRequired';

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('aviso de chave do Gemini obrigatória', () => {
  const events: string[] = [];
  const listener = (event: Event) => events.push((event as CustomEvent<{ message: string }>).detail.message);

  beforeEach(() => {
    resetGeminiKeyAnnouncementsForTests();
    events.length = 0;
    window.addEventListener(GEMINI_KEY_REQUIRED_EVENT, listener);
  });

  afterEach(() => {
    window.removeEventListener(GEMINI_KEY_REQUIRED_EVENT, listener);
  });

  it('reconhece só o código GEMINI_KEY_REQUIRED', () => {
    expect(isGeminiKeyRequiredPayload({ code: GEMINI_KEY_REQUIRED_CODE })).toBe(true);
    expect(isGeminiKeyRequiredPayload({ code: 'OUTRO' })).toBe(false);
    expect(isGeminiKeyRequiredPayload(null)).toBe(false);
  });

  it('lê a mensagem do 403 sem consumir a resposta original', async () => {
    const response = jsonResponse({ code: GEMINI_KEY_REQUIRED_CODE, error: 'Cadastre a chave.' }, 403);
    expect(await readGeminiKeyRequired(response)).toBe('Cadastre a chave.');
    expect(await response.json()).toEqual({ code: GEMINI_KEY_REQUIRED_CODE, error: 'Cadastre a chave.' });
  });

  it('ignora outros erros e respostas que não são JSON', async () => {
    expect(await readGeminiKeyRequired(jsonResponse({ error: 'proibido' }, 403))).toBeNull();
    expect(await readGeminiKeyRequired(jsonResponse({ code: GEMINI_KEY_REQUIRED_CODE }, 500))).toBeNull();
    expect(await readGeminiKeyRequired(new Response('texto', { status: 403 }))).toBeNull();
  });

  it('usa a mensagem padrão quando o 403 vem sem texto', async () => {
    expect(await readGeminiKeyRequired(jsonResponse({ code: GEMINI_KEY_REQUIRED_CODE }, 403))).toBe(GEMINI_KEY_DEFAULT_MESSAGE);
  });

  it('não repete o aviso em sequência', () => {
    expect(announceGeminiKeyRequired('a', 10_000)).toBe(true);
    expect(announceGeminiKeyRequired('b', 11_000)).toBe(false);
    expect(announceGeminiKeyRequired('c', 20_000)).toBe(true);
    expect(events).toEqual(['a', 'c']);
  });

  it('o fetch do cliente avisa só para Edge Functions e devolve a resposta intacta', async () => {
    const body = { code: GEMINI_KEY_REQUIRED_CODE, error: 'Sem chave.' };
    const base = vi.fn(async () => jsonResponse(body, 403));
    const wrapped = createGeminiKeyAwareFetch(base as unknown as typeof fetch);

    const restResponse = await wrapped('https://x.supabase.co/rest/v1/tabela');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual([]);
    expect(await restResponse.json()).toEqual(body);

    const fnResponse = await wrapped('https://x.supabase.co/functions/v1/gerar-texto-etp-secao', { method: 'POST' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual(['Sem chave.']);
    expect(fnResponse.status).toBe(403);
    expect(await fnResponse.json()).toEqual(body);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('abre o diálogo por evento', () => {
    const open = vi.fn();
    window.addEventListener(GEMINI_KEY_DIALOG_EVENT, open);
    openGeminiKeyDialog();
    window.removeEventListener(GEMINI_KEY_DIALOG_EVENT, open);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
