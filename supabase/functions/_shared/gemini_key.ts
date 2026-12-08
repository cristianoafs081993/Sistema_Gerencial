// Decide qual chave do Gemini cada chamada de IA usa.
// - Chave própria do usuário (Supabase Vault), quando ele cadastrou uma.
// - Chave institucional do ambiente, para Currais Novos e exceções da política,
//   para chamadas internas (service_role) e enquanto a política não exigir chave própria.
// - Bloqueio com GEMINI_KEY_REQUIRED nos demais casos.
// Nunca registre a chave em log nem a devolva em resposta.
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const GEMINI_KEY_REQUIRED_CODE = "GEMINI_KEY_REQUIRED";
export const GEMINI_KEY_REQUIRED_MESSAGE =
  "Para usar os recursos de IA do SIAGES, cadastre sua chave de API do Gemini no menu do seu usuário, em \"Chave do Gemini (IA)\".";

export type GeminiKeyAccess =
  | { allowed: true; source: "user"; apiKey: string; userId: string | null }
  | { allowed: true; source: "shared"; apiKey: null; userId: string | null }
  | { allowed: false; source: "missing"; apiKey: null; userId: string | null };

type ResolverRow = { mode?: string; api_key?: string | null };

let adminClient: SupabaseClient | null = null;

function getAdminClient(): SupabaseClient {
  if (!adminClient) {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return adminClient;
}

/** Chave institucional configurada no ambiente da Edge Function. */
export function sharedGeminiKeyFromEnv(): string | null {
  return Deno.env.get("GEMINI_API_KEY") ||
    Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY") ||
    Deno.env.get("GOOGLE_API_KEY") ||
    null;
}

function bearerToken(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() || null : null;
}

/** Chamadas internas (cron, workers) usam a service role e seguem com a chave institucional. */
export function isServiceRoleRequest(req: Request): boolean {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return Boolean(serviceKey) && bearerToken(req.headers.get("Authorization")) === serviceKey;
}

async function userIdFromRequest(req: Request): Promise<string | null> {
  const forwarded = (req.headers.get("x-user-jwt") ?? "").trim();
  const token = forwarded || bearerToken(req.headers.get("Authorization"));
  if (!token) return null;
  try {
    const { data, error } = await getAdminClient().auth.getUser(token);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/**
 * Resolve a chave para um usuário. Se a consulta falhar (por exemplo, a migration
 * ainda não foi aplicada), mantém o comportamento anterior: chave institucional.
 */
export async function resolveGeminiKeyForUser(userId: string | null): Promise<GeminiKeyAccess> {
  try {
    const { data, error } = await getAdminClient().rpc("ai_resolver_chave_gemini", { p_user_id: userId });
    if (error) {
      console.warn("[gemini-key] resolver indisponível, usando a chave institucional:", error.code ?? "erro");
      return { allowed: true, source: "shared", apiKey: null, userId };
    }
    const row = (data ?? {}) as ResolverRow;
    if (row.mode === "user" && typeof row.api_key === "string" && row.api_key) {
      return { allowed: true, source: "user", apiKey: row.api_key, userId };
    }
    if (row.mode === "missing") {
      return { allowed: false, source: "missing", apiKey: null, userId };
    }
    return { allowed: true, source: "shared", apiKey: null, userId };
  } catch {
    console.warn("[gemini-key] resolver indisponível, usando a chave institucional.");
    return { allowed: true, source: "shared", apiKey: null, userId };
  }
}

/** Resolve a chave a partir do token da requisição (usuário logado, extensão ou service role). */
export async function resolveGeminiKeyForRequest(req: Request): Promise<GeminiKeyAccess> {
  if (isServiceRoleRequest(req)) {
    return { allowed: true, source: "shared", apiKey: null, userId: null };
  }
  const userId = await userIdFromRequest(req);
  return resolveGeminiKeyForUser(userId);
}

/** Chave efetiva: a do usuário quando houver; senão a institucional informada. */
export function effectiveGeminiKey(access: GeminiKeyAccess, sharedKey: string | null | undefined): string | null {
  if (!access.allowed) return null;
  return access.source === "user" ? access.apiKey : (sharedKey || null);
}

export function geminiKeyRequiredBody() {
  return {
    error: GEMINI_KEY_REQUIRED_MESSAGE,
    code: GEMINI_KEY_REQUIRED_CODE,
  };
}

export function geminiKeyRequiredResponse(corsHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(geminiKeyRequiredBody()), {
    status: 403,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export class GeminiKeyRequiredError extends Error {
  code = GEMINI_KEY_REQUIRED_CODE;
  constructor() {
    super(GEMINI_KEY_REQUIRED_MESSAGE);
    this.name = "GeminiKeyRequiredError";
  }
}

// Contexto por execução, para workers que passam por muitas funções internas.
const geminiKeyContext = new AsyncLocalStorage<GeminiKeyAccess>();

export function runWithGeminiKey<T>(access: GeminiKeyAccess, fn: () => Promise<T>): Promise<T> {
  return geminiKeyContext.run(access, fn);
}

/** Chave efetiva da execução atual; fora de um contexto, a institucional. */
export function contextGeminiKey(sharedKey: string | null | undefined): string | null {
  const access = geminiKeyContext.getStore();
  if (!access) return sharedKey || null;
  if (!access.allowed) throw new GeminiKeyRequiredError();
  return effectiveGeminiKey(access, sharedKey);
}

/** Fallbacks pagos pela conta institucional (ex.: OpenRouter) só valem para quem usa a chave institucional. */
export function contextAllowsSharedFallbacks(): boolean {
  const access = geminiKeyContext.getStore();
  return !access || (access.allowed && access.source === "shared");
}
