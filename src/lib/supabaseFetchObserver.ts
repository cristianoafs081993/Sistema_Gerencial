// Observa as chamadas do cliente Supabase (funções, RPCs e tabelas) para a observabilidade de uso.
// O observador nunca altera a requisição nem a resposta, e erros do ouvinte são engolidos.

export type SupabaseRequestKind = 'edge_function' | 'rpc' | 'rest';

export type SupabaseRequestObservation = {
  kind: SupabaseRequestKind;
  name: string;
  status: number;
  ok: boolean;
  durationMs: number;
  aborted: boolean;
};

type Listener = (observation: SupabaseRequestObservation) => void;

const listeners = new Set<Listener>();

/** Chamadas da própria telemetria não são observadas, para não gerar laço. */
const IGNORED_NAMES = new Set(['record_usage_batch']);

export function classifySupabaseRequest(input: RequestInfo | URL): { kind: SupabaseRequestKind; name: string } | null {
  let pathname: string;
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    pathname = new URL(raw, 'http://localhost').pathname;
  } catch {
    return null;
  }

  const fn = pathname.match(/\/functions\/v1\/([A-Za-z0-9_-]{1,80})/);
  if (fn) return { kind: 'edge_function', name: fn[1] };

  const rpc = pathname.match(/\/rest\/v1\/rpc\/([A-Za-z0-9_]{1,80})/);
  if (rpc) return IGNORED_NAMES.has(rpc[1]) ? null : { kind: 'rpc', name: rpc[1] };

  const rest = pathname.match(/\/rest\/v1\/([A-Za-z0-9_]{1,80})/);
  if (rest) return { kind: 'rest', name: rest[1] };

  return null;
}

function notify(observation: SupabaseRequestObservation) {
  for (const listener of listeners) {
    try {
      listener(observation);
    } catch {
      // A telemetria nunca interfere na chamada.
    }
  }
}

function isAbortError(error: unknown) {
  return error instanceof DOMException ? error.name === 'AbortError' : (error as { name?: string })?.name === 'AbortError';
}

/**
 * fetch usado pelo cliente Supabase. Lê `globalThis.fetch` a cada chamada, para que mocks de teste
 * continuem valendo.
 */
export const observedFetch: typeof fetch = async (input, init) => {
  const target = classifySupabaseRequest(input);
  const baseFetch = globalThis.fetch;
  if (!target || listeners.size === 0) return baseFetch(input, init);

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = () => Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt));

  try {
    const response = await baseFetch(input, init);
    notify({ ...target, status: response.status, ok: response.ok, durationMs: elapsed(), aborted: false });
    return response;
  } catch (error) {
    notify({ ...target, status: 0, ok: false, durationMs: elapsed(), aborted: isAbortError(error) });
    throw error;
  }
};

export function subscribeSupabaseRequests(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
