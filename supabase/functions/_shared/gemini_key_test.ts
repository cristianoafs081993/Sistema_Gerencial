import {
  contextAllowsSharedFallbacks,
  contextGeminiKey,
  effectiveGeminiKey,
  GEMINI_KEY_REQUIRED_CODE,
  geminiKeyRequiredResponse,
  type GeminiKeyAccess,
  GeminiKeyRequiredError,
  isServiceRoleRequest,
  runWithGeminiKey,
} from "./gemini_key.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const userAccess: GeminiKeyAccess = { allowed: true, source: "user", apiKey: "chave-do-usuario", userId: "u1" };
const sharedAccess: GeminiKeyAccess = { allowed: true, source: "shared", apiKey: null, userId: "u2" };
const missingAccess: GeminiKeyAccess = { allowed: false, source: "missing", apiKey: null, userId: "u3" };

Deno.test("chave efetiva: própria vence a institucional; bloqueado não recebe chave", () => {
  assert(effectiveGeminiKey(userAccess, "institucional") === "chave-do-usuario", "usa a chave do usuário");
  assert(effectiveGeminiKey(sharedAccess, "institucional") === "institucional", "usa a institucional");
  assert(effectiveGeminiKey(missingAccess, "institucional") === null, "bloqueado fica sem chave");
});

Deno.test("contexto do worker carrega a chave certa e bloqueia sem chave", async () => {
  assert(contextGeminiKey("institucional") === "institucional", "fora de contexto usa a institucional");
  assert(contextAllowsSharedFallbacks(), "fora de contexto permite fallback institucional");
  await runWithGeminiKey(userAccess, async () => {
    await Promise.resolve();
    assert(contextGeminiKey("institucional") === "chave-do-usuario", "contexto usa a chave do usuário");
    assert(!contextAllowsSharedFallbacks(), "chave própria não usa o OpenRouter institucional");
  });
  await runWithGeminiKey(sharedAccess, async () => {
    assert(contextAllowsSharedFallbacks(), "chave institucional mantém o fallback");
  });
  await runWithGeminiKey(missingAccess, async () => {
    let blocked = false;
    try {
      contextGeminiKey("institucional");
    } catch (error) {
      blocked = error instanceof GeminiKeyRequiredError && error.code === GEMINI_KEY_REQUIRED_CODE;
    }
    assert(blocked, "sem chave lança GeminiKeyRequiredError");
  });
});

Deno.test("resposta de chave obrigatória é 403 com código", async () => {
  const response = geminiKeyRequiredResponse({ "Access-Control-Allow-Origin": "*" });
  assert(response.status === 403, "status 403");
  assert(response.headers.get("Access-Control-Allow-Origin") === "*", "mantém CORS");
  const body = await response.json();
  assert(body.code === GEMINI_KEY_REQUIRED_CODE && typeof body.error === "string", "corpo com código e mensagem");
});

Deno.test("chamada interna com service role segue na chave institucional", () => {
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-teste");
  const internal = new Request("https://x/functions/v1/f", { headers: { Authorization: "Bearer service-role-teste" } });
  const user = new Request("https://x/functions/v1/f", { headers: { Authorization: "Bearer token-de-usuario" } });
  assert(isServiceRoleRequest(internal), "reconhece service role");
  assert(!isServiceRoleRequest(user), "não confunde token de usuário");
});
