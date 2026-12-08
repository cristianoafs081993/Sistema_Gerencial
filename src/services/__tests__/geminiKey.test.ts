import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc },
}));

import {
  deleteGeminiKey,
  fetchGeminiKeyStatus,
  normalizeGeminiKeyStatus,
  saveGeminiKey,
  validateGeminiKeyFormat,
  verifyGeminiKeyWithGoogle,
} from '@/services/geminiKey';

const KEY = 'AIzaSyTESTE_chave-1234567890abcdWXYZ';
const statusRow = { has_key: true, key_hint: 'WXYZ', updated_at: '2026-12-07T23:00:00Z', uses_shared_key: false, enforced: true, required: false };

describe('chave própria do Gemini', () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
  });

  it('normaliza o status sem expor a chave', () => {
    expect(normalizeGeminiKeyStatus(statusRow)).toEqual({
      hasKey: true,
      keyHint: 'WXYZ',
      updatedAt: '2026-12-07T23:00:00Z',
      usesSharedKey: false,
      enforced: true,
      required: false,
    });
    expect(normalizeGeminiKeyStatus(null)).toMatchObject({ hasKey: false, keyHint: null, required: false });
  });

  it('valida o formato antes de enviar', () => {
    expect(validateGeminiKeyFormat('')).toMatch(/Cole/);
    expect(validateGeminiKeyFormat('abc def ghi jkl mno pqr stu')).toMatch(/espaços/);
    expect(validateGeminiKeyFormat('curta')).toMatch(/não parece/);
    expect(validateGeminiKeyFormat(`  ${KEY}  `)).toBeNull();
  });

  it('testa a chave no Google pelo cabeçalho, nunca na URL', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    expect(await verifyGeminiKeyWithGoogle(KEY, fetchImpl as unknown as typeof fetch)).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
  });

  it('explica quando o Google recusa a chave', async () => {
    const refused = vi.fn(async () => new Response('{}', { status: 400 }));
    const result = await verifyGeminiKeyWithGoogle(KEY, refused as unknown as typeof fetch);
    expect(result.ok).toBe(false);
    const offline = vi.fn(async () => { throw new Error('rede'); });
    expect((await verifyGeminiKeyWithGoogle(KEY, offline as unknown as typeof fetch)).ok).toBe(false);
  });

  it('salva pela RPC com a chave sem espaços', async () => {
    mocks.rpc.mockResolvedValue({ data: statusRow, error: null });
    const status = await saveGeminiKey(` ${KEY} `, { skipGoogleCheck: true });
    expect(mocks.rpc).toHaveBeenCalledWith('ai_salvar_minha_chave', { p_api_key: KEY });
    expect(status.keyHint).toBe('WXYZ');
  });

  it('não chama a RPC com chave em formato inválido', async () => {
    await expect(saveGeminiKey('curta', { skipGoogleCheck: true })).rejects.toThrow(/não parece/);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('consulta e apaga pelas RPCs do usuário logado', async () => {
    mocks.rpc.mockResolvedValue({ data: { ...statusRow, has_key: false, key_hint: null }, error: null });
    expect((await fetchGeminiKeyStatus()).hasKey).toBe(false);
    expect(mocks.rpc).toHaveBeenLastCalledWith('ai_minha_chave_status');
    await deleteGeminiKey();
    expect(mocks.rpc).toHaveBeenLastCalledWith('ai_apagar_minha_chave');
  });

  it('propaga erro da RPC', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Sessão obrigatória.' } });
    await expect(fetchGeminiKeyStatus()).rejects.toThrow('Sessão obrigatória.');
  });
});
