import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  classifySupabaseRequest,
  observedFetch,
  subscribeSupabaseRequests,
  type SupabaseRequestObservation,
} from '@/lib/supabaseFetchObserver';

const BASE = 'https://abc.supabase.co';

describe('supabaseFetchObserver', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('classifica funcoes, RPCs e tabelas e ignora a propria telemetria', () => {
    expect(classifySupabaseRequest(`${BASE}/functions/v1/gerar-etp-comprasnet`)).toEqual({ kind: 'edge_function', name: 'gerar-etp-comprasnet' });
    expect(classifySupabaseRequest(`${BASE}/rest/v1/rpc/set_user_campus_uasg`)).toEqual({ kind: 'rpc', name: 'set_user_campus_uasg' });
    expect(classifySupabaseRequest(`${BASE}/rest/v1/empenhos?select=*`)).toEqual({ kind: 'rest', name: 'empenhos' });
    expect(classifySupabaseRequest(`${BASE}/rest/v1/rpc/record_usage_batch`)).toBeNull();
    expect(classifySupabaseRequest(`${BASE}/auth/v1/token`)).toBeNull();
    expect(classifySupabaseRequest(new Request(`${BASE}/functions/v1/suap-proxy`))).toEqual({ kind: 'edge_function', name: 'suap-proxy' });
  });

  it('mede duracao e status sem alterar a resposta', async () => {
    const response = new Response('{}', { status: 502 });
    globalThis.fetch = vi.fn(async () => response) as typeof fetch;
    const seen: SupabaseRequestObservation[] = [];
    const unsubscribe = subscribeSupabaseRequests((o) => seen.push(o));
    await expect(observedFetch(`${BASE}/functions/v1/suap-proxy`, { method: 'POST' })).resolves.toBe(response);
    unsubscribe();
    expect(seen).toEqual([expect.objectContaining({ kind: 'edge_function', name: 'suap-proxy', status: 502, ok: false, aborted: false })]);
  });

  it('repassa erros de rede, marca cancelamentos e isola falhas do ouvinte', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException('cancelado', 'AbortError');
    }) as typeof fetch;
    const seen: SupabaseRequestObservation[] = [];
    const unsubscribe = subscribeSupabaseRequests((o) => {
      seen.push(o);
      throw new Error('ouvinte quebrado');
    });
    await expect(observedFetch(`${BASE}/rest/v1/rpc/x`)).rejects.toThrow('cancelado');
    unsubscribe();
    expect(seen[0]).toMatchObject({ kind: 'rpc', status: 0, aborted: true });
  });
});
