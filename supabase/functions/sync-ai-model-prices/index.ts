import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { LITELLM_PRICES_URL, planPriceUpdates, summarizePlans, type Catalog, type PriceRow } from "../_shared/ai_price_sync.ts";

// Atualiza public.ai_model_prices com a lista pública de preços do LiteLLM.
// Chamada pelo cron diário (segredo interno do Vault) ou pelo superadmin na tela Uso do sistema.
// Se a lista não responder, os preços atuais ficam como estão.

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,x-sync-secret",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const service = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function isAuthorized(request: Request) {
  const secret = request.headers.get("x-sync-secret");
  if (secret) {
    const { data, error } = await service.rpc("validate_ai_price_sync_secret", { p_secret: secret });
    return !error && data === true;
  }
  const authorization = request.headers.get("Authorization");
  if (!authorization) return false;
  const client = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.rpc("is_superadmin_jwt");
  return !error && data === true;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "Método não permitido." }, 405);
  if (!(await isAuthorized(request))) return reply({ error: "Não autorizado." }, 401);

  const { data: rows, error } = await service
    .from("ai_model_prices")
    .select("id,input_usd_per_mtok,output_usd_per_mtok,litellm_key,litellm_tier,auto_update,price_source")
    .eq("active", true);
  if (error) return reply({ error: "Falha ao ler os preços atuais." }, 500);

  const now = new Date().toISOString();
  let catalog: Catalog;
  try {
    const response = await fetch(LITELLM_PRICES_URL, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    catalog = await response.json();
  } catch (fetchError) {
    const detail = `lista de preços indisponível (${fetchError instanceof Error ? fetchError.message : "erro"}); mantido o último preço`;
    await service.from("ai_model_prices").update({ last_synced_at: now, last_sync_status: detail })
      .eq("active", true).eq("auto_update", true);
    return reply({ error: detail }, 502);
  }

  const plans = planPriceUpdates((rows ?? []) as PriceRow[], catalog);
  const failures: string[] = [];
  for (const plan of plans) {
    if (plan.status === "ignorado") continue;
    const update: Record<string, unknown> = {
      last_synced_at: now,
      last_sync_status: plan.status === "atualizado" ? "atualizado" : `${plan.status}${"detail" in plan && plan.detail ? `: ${plan.detail}` : ""}`,
    };
    if (plan.status === "sem_mudanca") update.checked_at = now.slice(0, 10);
    if (plan.status === "atualizado") {
      Object.assign(update, {
        input_usd_per_mtok: plan.input,
        output_usd_per_mtok: plan.output,
        checked_at: now.slice(0, 10),
        updated_at: now,
      });
      const history = await service.from("ai_model_price_history").insert({
        price_id: plan.id,
        input_usd_per_mtok: plan.input,
        output_usd_per_mtok: plan.output,
        previous_input_usd_per_mtok: plan.previousInput,
        previous_output_usd_per_mtok: plan.previousOutput,
        source: "litellm",
      });
      if (history.error) failures.push(plan.id);
    }
    const result = await service.from("ai_model_prices").update(update).eq("id", plan.id);
    if (result.error) failures.push(plan.id);
  }

  return reply({ summary: summarizePlans(plans), failures }, failures.length ? 500 : 200);
});
