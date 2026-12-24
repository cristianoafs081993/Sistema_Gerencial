import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateUserFromToken,
  corsHeaders,
  getUserTokenFromRequest,
  jsonResponse,
} from "../_shared/process_pdf_shared.ts";
import { parseJsonResponse } from "../_shared/json_response.ts";
import { contextGeminiKey, geminiKeyRequiredResponse, resolveGeminiKeyForUser, runWithGeminiKey } from "../_shared/gemini_key.ts";
import { lerErroGemini, lerPedido, montarPrompt, RESPONSE_SCHEMA } from "../_shared/lista_verificacao.ts";

// Localiza, nos textos do processo, os itens da lista de verificacao da AGU. Nao grava nada: as citacoes
// sao conferidas no navegador, que tem os documentos.

const TIMEOUT_MS = 130_000;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const MODEL = Deno.env.get("GEMINI_LISTA_VERIFICACAO_MODEL") ?? "gemini-2.5-flash";

async function localizar(prompt: string, documentos: string) {
  const apiKey = contextGeminiKey(GEMINI_API_KEY);
  if (!apiKey) throw new Error("GEMINI_API_KEY não configurada no Supabase.");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { text: `--- DOCUMENTOS ---\n${documentos}\n--- FIM ---` }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 40000,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const { status, ...erro } = lerErroGemini(response.status, payload);
    return { status, corpo: erro as Record<string, unknown> };
  }
  const text = (payload?.candidates?.[0]?.content?.parts ?? [])
    .map((part: { text?: unknown }) => typeof part?.text === "string" ? part.text : "")
    .join("")
    .trim();
  if (!text) throw new Error("A IA não devolveu a lista. Tente novamente.");
  return { status: 200, corpo: parseJsonResponse(text) as Record<string, unknown> };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  try {
    const token = getUserTokenFromRequest(req);
    if (!token) return jsonResponse({ error: "Unauthorized: missing user token" }, 401);
    const user = await authenticateUserFromToken(token);
    const keyAccess = await resolveGeminiKeyForUser(user.id);
    if (!keyAccess.allowed) return geminiKeyRequiredResponse(corsHeaders);

    const { itens, documentos } = lerPedido(await req.json().catch(() => null));
    const { status, corpo } = await runWithGeminiKey(keyAccess, () => localizar(montarPrompt(itens), documentos));
    // So contagens no log: os documentos podem ter dados pessoais.
    console.info("[gerar-lista-verificacao]", { status, itens: itens.length, chars: documentos.length, code: corpo.code });
    return jsonResponse(corpo, status);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("invalid user token")) return jsonResponse({ error: `Unauthorized: ${message}` }, 401);
    console.error("[gerar-lista-verificacao]", message);
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return jsonResponse({ code: "TEMPO", error: "A leitura demorou demais. Tente novamente." }, 504);
    }
    return jsonResponse({ error: message }, /inválido|excede o limite/.test(message) ? 400 : 500);
  }
});
