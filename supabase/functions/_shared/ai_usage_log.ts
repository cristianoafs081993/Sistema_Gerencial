// Registro do uso de IA para funções que não têm um cliente Supabase à mão.
// Fica separado de ai_usage.ts porque importa o cliente do Supabase (jsr:), que os testes
// do front-end não carregam.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { recordAiUsage, type InsertClient } from "./ai_usage.ts";

let serviceClient: InsertClient | null | undefined;

function getServiceClient(): InsertClient | null {
  if (serviceClient !== undefined) return serviceClient;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  serviceClient = url && key
    ? createClient(url, key, { auth: { persistSession: false } }) as unknown as InsertClient
    : null;
  return serviceClient;
}

/**
 * Registra o uso de uma resposta do Gemini (generateContent) em nome do usuário, com o
 * cliente de serviço. Para funções que não têm um cliente Supabase à mão. Nunca lança erro.
 */
export async function logGeminiUsage(
  feature: string,
  model: string,
  response: unknown,
  userId: string | null = null,
) {
  const client = getServiceClient();
  if (!client) return;
  await recordAiUsage(client, { feature, userId }, "google", model, response);
}

/**
 * Embeddings não devolvem a contagem de tokens; estima cerca de 4 caracteres por token.
 * Nunca lança erro.
 */
export async function logEmbeddingUsage(
  feature: string,
  model: string,
  texts: string[],
  userId: string | null = null,
) {
  const client = getServiceClient();
  if (!client) return;
  const characters = texts.reduce((total, text) => total + String(text ?? "").length, 0);
  await recordAiUsage(client, { feature, userId }, "google", model, {
    usageMetadata: { promptTokenCount: Math.ceil(characters / 4), candidatesTokenCount: 0 },
  });
}

/**
 * Lê o id do usuário (claim "sub") do token Bearer da requisição, sem validar a assinatura.
 * Serve só para atribuir o uso de IA em funções que não consultam o usuário; nunca use para
 * autorizar nada. Devolve null para a chave anônima ou um token ilegível.
 */
export function userIdFromRequest(request: Request): string | null {
  const token = request.headers.get("x-user-jwt")
    ?? request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "")
    ?? "";
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const sub = (JSON.parse(json) as { sub?: unknown })?.sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch {
    return null;
  }
}
