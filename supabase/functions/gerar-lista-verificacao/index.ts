import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  authenticateUserFromToken,
  corsHeaders,
  getUserTokenFromRequest,
  jsonResponse,
} from "../_shared/process_pdf_shared.ts";
import { parseJsonResponse } from "../_shared/json_response.ts";
import { contextGeminiKey, geminiKeyRequiredResponse, resolveGeminiKeyForUser, runWithGeminiKey } from "../_shared/gemini_key.ts";
import {
  lerErroGemini,
  lerPedido,
  lerPedidoTranscricao,
  lerThinkingBudget,
  montarPrompt,
  montarPromptTranscricao,
  RESPONSE_SCHEMA,
  thinkingConfigParaModelo,
  TRANSCRICAO_RESPONSE_SCHEMA,
  type PaginaTranscricaoPedido,
} from "../_shared/lista_verificacao.ts";

// Localiza, nos textos do processo, os itens da lista de verificacao da AGU e transcreve paginas
// escaneadas sob demanda. Nao grava nada: as citacoes sao conferidas no navegador, que tem os documentos.

const TIMEOUT_MS = 130_000;
const OCR_TIMEOUT_MS = 90_000;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const MODEL = Deno.env.get("GEMINI_LISTA_VERIFICACAO_MODEL") ?? "gemini-2.5-flash";
const OCR_MODEL = Deno.env.get("GEMINI_LISTA_VERIFICACAO_OCR_MODEL") ?? "gemini-2.5-flash-lite";
const THINKING_BUDGET = lerThinkingBudget(Deno.env.get("GEMINI_LISTA_VERIFICACAO_THINKING_BUDGET"), 0);

async function chamarGemini(
  modelo: string,
  parts: Array<Record<string, unknown>>,
  generationConfig: Record<string, unknown>,
  timeoutMs: number,
) {
  const apiKey = contextGeminiKey(GEMINI_API_KEY);
  if (!apiKey) throw new Error("GEMINI_API_KEY não configurada no Supabase.");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig,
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
  if (!text) throw new Error("A IA não devolveu a resposta esperada. Tente novamente.");
  return { status: 200, corpo: parseJsonResponse(text) as Record<string, unknown> };
}

async function localizar(prompt: string, documentos: string) {
  return chamarGemini(
    MODEL,
    [{ text: prompt }, { text: `--- DOCUMENTOS ---\n${documentos}\n--- FIM ---` }],
    {
      temperature: 0,
      maxOutputTokens: 40000,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
      ...thinkingConfigParaModelo(MODEL, THINKING_BUDGET),
    },
    TIMEOUT_MS,
  );
}

async function transcrever(paginas: PaginaTranscricaoPedido[]) {
  const parts: Array<Record<string, unknown>> = [
    { text: montarPromptTranscricao(paginas.map((p) => p.id)) },
    ...paginas.flatMap((p) => [
      { text: `Página ${p.id}:` },
      { inline_data: { mime_type: p.mimeType, data: p.data } },
    ]),
  ];
  return chamarGemini(
    OCR_MODEL,
    parts,
    {
      temperature: 0,
      maxOutputTokens: 16000,
      responseMimeType: "application/json",
      responseSchema: TRANSCRICAO_RESPONSE_SCHEMA,
      ...thinkingConfigParaModelo(OCR_MODEL, 0),
    },
    OCR_TIMEOUT_MS,
  );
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

    const body = await req.json().catch(() => null);
    if ((body as { acao?: unknown } | null)?.acao === "transcrever") {
      const { paginas } = lerPedidoTranscricao(body);
      const { status, corpo } = await runWithGeminiKey(keyAccess, () => transcrever(paginas));
      const charsBase64 = paginas.reduce((acc, p) => acc + p.data.length, 0);
      console.info("[gerar-lista-verificacao:ocr]", { status, paginas: paginas.length, charsBase64, code: corpo.code });
      return jsonResponse(corpo, status);
    }

    const { itens, documentos } = lerPedido(body);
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
