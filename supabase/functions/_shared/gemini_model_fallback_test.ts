import { detectErrorCode, GeminiModelUnavailableError, geminiModelsToTry, isGeminiAccessErrorCode, isRetryableErrorCode } from "./process_pdf_shared.ts";

function assertEquals(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`);
  }
}

Deno.test("tenta o modelo principal e depois o reserva", () => {
  assertEquals(geminiModelsToTry("gemini-2.5-flash-lite", "gemini-3.5-flash-lite", false), ["gemini-2.5-flash-lite", "gemini-3.5-flash-lite"]);
});

Deno.test("chave sem acesso ao principal vai direto ao reserva", () => {
  assertEquals(geminiModelsToTry("gemini-2.5-flash-lite", "gemini-3.5-flash-lite", true), ["gemini-3.5-flash-lite"]);
});

Deno.test("modelos iguais nao repetem a chamada", () => {
  assertEquals(geminiModelsToTry("gemini-3.5-flash-lite", "gemini-3.5-flash-lite", false), ["gemini-3.5-flash-lite"]);
});

Deno.test("404 de modelo vira codigo proprio, nao unknown", () => {
  const error = new GeminiModelUnavailableError("gemini-2.5-flash-lite", 404, "no longer available to new users");
  assertEquals(detectErrorCode({ error }), "gemini_modelo_indisponivel");
});

Deno.test("chave recusada (403) vira codigo proprio e nao repete", () => {
  const error = new Error("gemini_chave_sem_acesso: o Google recusou a chave do Gemini (403) details: free tier is not available");
  const code = detectErrorCode({ error });
  assertEquals(code, "gemini_chave_sem_acesso");
  assertEquals(isGeminiAccessErrorCode(code), true);
  assertEquals(isRetryableErrorCode(code), false);
});
