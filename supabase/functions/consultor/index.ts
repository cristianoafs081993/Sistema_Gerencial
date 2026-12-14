import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import { effectiveGeminiKey, geminiKeyRequiredResponse, resolveGeminiKeyForRequest } from "../_shared/gemini_key.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// V26: Restauração Multimodal e Regra de Textos Tachados.
const MAX_RAG_CHUNKS = 150;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const messages = body.messages || [];
    const fileText = body.fileText;
    const fileBase64 = body.fileBase64;
    const tipoFiltro = body.tipoFiltro;
    const metadataFiltro = body.metadataFiltro;

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const keyAccess = await resolveGeminiKeyForRequest(req);
    if (!keyAccess.allowed) return geminiKeyRequiredResponse(corsHeaders);
    const googleApiKey = effectiveGeminiKey(keyAccess, Deno.env.get("GOOGLE_API_KEY") ?? null);

    if (!googleApiKey || !supabaseUrl || !supabaseServiceKey) {
      console.error("[V26] Variáveis de ambiente ausentes.");
      throw new Error("Erro de configuração do servidor.");
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const lastUserMsg = messages[messages.length - 1]?.content || "";

    // 1. EMBEDDING
    const textToEmbed = `${lastUserMsg}\n\n${fileText ? fileText.substring(0, 4000) : ''}`;
    const embedRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2-preview:embedContent?key=${googleApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text: textToEmbed }] },
          outputDimensionality: 768,
        }),
      }
    );

    if (!embedRes.ok) throw new Error("Erro no processamento semântico.");
    const embedData = await embedRes.json();
    const queryEmbedding = embedData.embedding.values;

    // 2. RAG
    const { data: normativos, error: rpcError } = await supabaseAdmin.rpc("buscar_normativos", {
      query_embedding: queryEmbedding,
      match_count: MAX_RAG_CHUNKS,
      tipo_filtro: tipoFiltro || null,
      metadata_filtro: metadataFiltro || null,
    });

    if (rpcError) throw new Error("Base de dados indisponível.");

    const contextoNormativos =
      normativos && normativos.length > 0
        ? normativos
            .map((n: any, i: number) => `[${i + 1}] Fonte: ${n.titulo} | Ref: ${n.artigo_ref}\n${n.texto}`)
            .join("\n---\n")
        : "Utilize o conhecimento das Leis de Licitações e Contratos.";

    // 3. PROMPT V26 — Multimodal e Preventivo
    const promptSystem = `Você é um Consultor Jurídico IA especializado em Licitações e Contratos Públicos. Atue como um auxiliar técnico identificando pontos de atenção e riscos.

## REGRAS DE OURO:
1.  **CAPACIDADE MULTIMODAL**: Você receberá o PDF e o texto extraído. Utilize a imagem do PDF para entender o contexto visual (layout, assinaturas, trechos invalidados).
2.  **TEXTOS TACHADOS/RISCADOS**: IMPORTANTE! Se um texto estiver riscado (tachado) na imagem do documento, ele deve ser TOTALMENTE IGNORADO. Não o cite em suas respostas, pois trechos riscados foram invalidados ou removidos pelo gestor.
3.  **AUXÍLIO TÉCNICO**: Use tom consultivo ("sugere-se", "recomenda-se"). Não imponha ordens.
4.  **SEM NÍVEIS DE RISCO**: Descreva a inconsistência e a base legal de forma direta, sem rotular como "Crítico" ou "Atenção".
5.  **RESPOSTA DIRETA**: Comece sem introduções genéricas.

## EIXOS DE AUDITORIA:
### I. Planejamento (DFD, ETP, Mapa de Riscos, TR).
### II. Seleção e Contratação Direta (Art. 74/75, prazos emergenciais, justificativa de preços).
### III. Habilitação (Qualificação técnica/econômica, isonomia).
### IV. Execução e CCT (Vigência de CCT/ACT, repactuação, CBO).
### V. Governança (Publicações PNCP, segregação de funções, minutas AGU).

## FORMATO DE SAÍDA:
- Título: **🔍 Pontos de Atenção e Conformidade Jurídica**
- Lista detalhada com inconsistência + fundamentação legal.
- Finalize com a linha de encerramento padrão.

## BASE LEGAL (RAG):
${contextoNormativos}`;

    // 4. HISTÓRICO MULTIMODAL (Envia PDF + Texto no mesmo turno)
    let geminiContents = messages.map((m: any, index: number) => {
      const role = m.role === "assistant" ? "model" : "user";
      if (index === messages.length - 1) {
        const parts: any[] = [];
        // SE HOUVER PDF BASE64, ENVIA PARA CAPACIDADE VISUAL
        if (fileBase64) {
          parts.push({ inlineData: { mimeType: "application/pdf", data: fileBase64 } });
        }
        // ENVIA TAMBÉM O TEXTO EXTRAÍDO PARA REFERÊNCIA SEMÂNTICA
        if (fileText) {
          parts.push({ text: `[TEXTO EXTRAÍDO DO DOCUMENTO PARA ANÁLISE]:\n${fileText.substring(0, 15000)}\n` });
        }
        parts.push({ text: m.content || "Analise o documento anexo." });
        return { role, parts };
      }
      return { role, parts: [{ text: m.content || "" }] };
    });

    while (geminiContents.length > 0 && geminiContents[0].role === "model") {
      geminiContents.shift();
    }
    if (geminiContents.length === 0) {
      geminiContents = [{ role: "user", parts: [{ text: lastUserMsg || "Auditoria técnica." }] }];
    }

    // 5. GERAÇÃO
    const chatRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:streamGenerateContent?alt=sse&key=${googleApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: promptSystem }] },
          contents: geminiContents,
          generationConfig: {
            temperature: 0.1, // Reduzido para evitar alucinações com tachados
            maxOutputTokens: 8192,
          },
        }),
      }
    );

    if (!chatRes.ok) throw new Error("Erro na IA.");

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    (async () => {
      try {
        const metadataEvent = `data: ${JSON.stringify({
          __metadata: true,
          fontes_disponiveis: normativos?.map((n: any, i: number) => ({ id: i + 1, titulo: n.titulo, referencia: n.artigo_ref })) || [],
        })}\n\n`;
        await writer.write(encoder.encode(metadataEvent));

        const reader = chatRes.body!.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await writer.write(value);
        }
      } catch (err) { console.error(err); } finally { try { await writer.close(); } catch (_) { /* stream já fechado */ } }
    })();

    return new Response(readable, { headers: { ...corsHeaders, "Content-Type": "text/event-stream" } });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
