-- Simulação do custo de API da IA (dez/2026).
--
-- 1. ai_model_prices: tabela de preços por provedor/modelo (US$ por milhão de tokens),
--    com quantos tokens cada provedor cobra por página de PDF. Editável pelo superadmin.
-- 2. ai_usage_events: uso medido de IA (tokens que o provedor devolve em cada chamada).
--    Gravada só pelas Edge Functions (service role).
-- 3. get_ai_cost_simulation(p_from, p_to): custo por mês, usuário e campus em cada modelo.
--    Usa o uso medido quando existe; antes disso, estima a partir de process_extraction_runs.
--    O superadmin vê todos; os demais veem só o próprio uso.

-- ── 1. Preços ─────────────────────────────────────────────────────────────────
create table if not exists public.ai_model_prices (
  id text primary key,
  provider text not null,
  model text not null,
  label text not null,
  role text not null check (role in ('atual', 'equivalente', 'economico', 'superior')),
  input_usd_per_mtok numeric not null check (input_usd_per_mtok >= 0),
  output_usd_per_mtok numeric not null check (output_usd_per_mtok >= 0),
  long_prompt_threshold_tokens integer,
  long_input_usd_per_mtok numeric,
  long_output_usd_per_mtok numeric,
  tokens_per_pdf_page integer not null check (tokens_per_pdf_page > 0),
  extra_usd_per_pdf_page numeric not null default 0,
  notes text,
  source_url text not null,
  checked_at date not null,
  sort_order integer not null default 100,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.ai_model_prices enable row level security;

drop policy if exists ai_model_prices_select_authenticated on public.ai_model_prices;
create policy ai_model_prices_select_authenticated on public.ai_model_prices
  for select to authenticated using (true);

drop policy if exists ai_model_prices_write_superadmin on public.ai_model_prices;
create policy ai_model_prices_write_superadmin on public.ai_model_prices
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());

-- Preços conferidos em 7/12/2026 nas páginas oficiais. Tokens por página:
-- Gemini 2.5 = 258 (documentação do Gemini); Gemini 3.x ≈ 560 (resolução média, estimado);
-- OpenAI ≈ 1.600 (texto extraído + imagem em detalhe baixo, estimado);
-- Claude ≈ 3.000 (doc: 1.500–3.000 de texto + até 1.568 da imagem da página);
-- Mistral: OCR cobrado por página (US$ 2 por mil) + ≈ 1.500 tokens de texto.
insert into public.ai_model_prices
  (id, provider, model, label, role, input_usd_per_mtok, output_usd_per_mtok,
   long_prompt_threshold_tokens, long_input_usd_per_mtok, long_output_usd_per_mtok,
   tokens_per_pdf_page, extra_usd_per_pdf_page, notes, source_url, checked_at, sort_order)
values
  ('gemini-2.5-flash-lite', 'Google', 'gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite (pago)', 'atual',
   0.10, 0.40, null, null, null, 258, 0, 'Modelo que o SIAGES usa hoje, no plano pago.',
   'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07', 10),
  ('gemini-2.5-flash-lite-batch', 'Google', 'gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite (lote)', 'economico',
   0.05, 0.20, null, null, null, 258, 0, 'Metade do preço, mas a resposta pode levar até 24 h.',
   'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07', 11),
  ('gemini-2.5-flash', 'Google', 'gemini-2.5-flash', 'Gemini 2.5 Flash', 'superior',
   0.30, 2.50, null, null, null, 258, 0, 'Modelo de reserva no código.',
   'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07', 12),
  ('gemini-3.1-flash-lite', 'Google', 'gemini-3.1-flash-lite', 'Gemini 3.1 Flash-Lite', 'equivalente',
   0.25, 1.50, null, null, null, 560, 0, 'Sucessor do 2.5 Flash-Lite.',
   'https://ai.google.dev/gemini-api/docs/pricing', '2026-12-07', 13),
  ('gpt-5.4-mini', 'OpenAI', 'gpt-5.4-mini', 'GPT-5.4 mini', 'equivalente',
   0.75, 4.50, null, null, null, 1600, 0, null,
   'https://developers.openai.com/api/docs/pricing', '2026-12-07', 20),
  ('gpt-5.4-nano', 'OpenAI', 'gpt-5.4-nano', 'GPT-5.4 nano', 'economico',
   0.20, 1.25, null, null, null, 1600, 0, null,
   'https://developers.openai.com/api/docs/pricing', '2026-12-07', 21),
  ('claude-haiku-5-5', 'Anthropic', 'claude-haiku-5-5', 'Claude Haiku 5.5', 'equivalente',
   0.10, 0.50, 100000, 0.50, 2.50, 3000, 0, 'Preço sobe acima de 100 mil tokens por chamada.',
   'https://platform.claude.com/docs/en/about-claude/pricing', '2026-12-07', 30),
  ('claude-sonnet-5-5', 'Anthropic', 'claude-sonnet-5-5', 'Claude Sonnet 5.5', 'superior',
   2.00, 10.00, null, null, null, 3000, 0, null,
   'https://platform.claude.com/docs/en/about-claude/pricing', '2026-12-07', 31),
  ('mistral-ocr3-small4', 'Mistral', 'mistral-ocr-3 + mistral-small-4', 'Mistral OCR 3 + Small 4', 'equivalente',
   0.15, 0.60, null, null, null, 1500, 0.002, 'OCR cobrado por página.',
   'https://docs.mistral.ai/inference/pricing', '2026-12-07', 40),
  ('mistral-ocr3-ministral8b', 'Mistral', 'mistral-ocr-3 + ministral-3-8b', 'Mistral OCR 3 + Ministral 8B', 'economico',
   0.15, 0.15, null, null, null, 1500, 0.002, 'OCR cobrado por página.',
   'https://docs.mistral.ai/inference/pricing', '2026-12-07', 41)
on conflict (id) do nothing;

-- ── 2. Uso medido ─────────────────────────────────────────────────────────────
create table if not exists public.ai_usage_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  campus_uasg text,
  feature text not null,
  provider text not null,
  model text not null,
  key_source text not null default 'siages' check (key_source in ('siages', 'usuario')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  thinking_tokens integer not null default 0 check (thinking_tokens >= 0),
  document_tokens integer not null default 0 check (document_tokens >= 0),
  job_id uuid,
  run_id uuid
);

create index if not exists ai_usage_events_occurred_at_idx on public.ai_usage_events (occurred_at);
create index if not exists ai_usage_events_user_idx on public.ai_usage_events (user_id, occurred_at);
create index if not exists ai_usage_events_run_idx on public.ai_usage_events (run_id) where run_id is not null;

alter table public.ai_usage_events enable row level security;

drop policy if exists ai_usage_events_select_own_or_superadmin on public.ai_usage_events;
create policy ai_usage_events_select_own_or_superadmin on public.ai_usage_events
  for select to authenticated using (public.is_superadmin_jwt() or user_id = (select auth.uid()));

-- ── 3. Simulação ──────────────────────────────────────────────────────────────
create or replace function public.get_ai_cost_simulation(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_all boolean := public.is_superadmin_jwt();
  v_from timestamptz;
  v_to timestamptz;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Sessão expirada.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 800 then
    raise exception 'Período máximo de 800 dias.' using errcode = '22023';
  end if;

  v_from := p_from::timestamp at time zone 'America/Fortaleza';
  v_to := (p_to + 1)::timestamp at time zone 'America/Fortaleza';

  with
  users_all as (
    select u.id as user_id, u.email, coalesce(p.campus_uasg, '158366') as campus_uasg
      from auth.users u
      left join public.user_campus_preferences p on p.user_id = u.id
  ),
  prices as (
    select * from public.ai_model_prices where active
  ),
  -- Uso medido: tokens devolvidos pelo provedor (Gemini). Para os outros provedores,
  -- a parte de PDF é recalculada pela quantidade de tokens que cada um cobra por página.
  measured as (
    select e.user_id, e.campus_uasg, e.run_id,
           to_char(e.occurred_at at time zone 'America/Fortaleza', 'YYYY-MM') as month,
           e.input_tokens, e.output_tokens + e.thinking_tokens as output_tokens,
           e.document_tokens / 258.0 as pdf_pages
      from public.ai_usage_events e
     where e.occurred_at >= v_from and e.occurred_at < v_to
       and (v_all or e.user_id = v_uid)
  ),
  measured_runs as (
    select distinct run_id from measured where run_id is not null
  ),
  -- Estimativa para extrações sem uso medido (antes do registro de tokens existir):
  -- PDF leve = 1 chamada com o PDF inteiro; PDF pesado (> 10 páginas ou > 2 MB) = blocos de
  -- 5 páginas com 1 de sobreposição; mais a conferência de notas fiscais no PDF inteiro quando
  -- a extração terminou com até 1 nota. Prompt de 900 tokens (1.700 na conferência) e
  -- 500 tokens de saída por chamada.
  runs as (
    select r.tenant_id as user_id,
           to_char(r.created_at at time zone 'America/Fortaleza', 'YYYY-MM') as month,
           coalesce(r.input_page_count, 0) as pages,
           (coalesce(r.input_page_count, 0) > 10 or coalesce(r.input_byte_size, 0) > 2097152) as heavy,
           (r.status = 'completed'
             and coalesce(jsonb_array_length(case when jsonb_typeof(r.result_snapshot -> 'extracted' -> 'notas_fiscais') = 'array'
                                                  then r.result_snapshot -> 'extracted' -> 'notas_fiscais' end), 0) <= 1) as verify
      from public.process_extraction_runs r
     where r.created_at >= v_from and r.created_at < v_to
       and (v_all or r.tenant_id = v_uid)
       and r.id not in (select run_id from measured_runs)
  ),
  estimated_calls as (
    -- chamadas principais
    select user_id, month, pages as run_pages,
           case when heavy then (pages + n - 1) else pages end::numeric as pdf_pages,
           (n * 900)::numeric as text_tokens,
           case when heavy then 5 else pages end as pages_per_call,
           n as calls, 1 as runs
      from (select *, case when heavy then greatest(1, ceil((pages - 1) / 4.0))::int else 1 end as n from runs) x
    union all
    -- conferência de notas fiscais
    select user_id, month, 0, pages::numeric, 1700, pages, 1, 0
      from runs where verify
  ),
  costs as (
    select c.user_id, c.month, pr.id as price_id, 'estimado' as basis,
           sum(c.runs) as runs, sum(c.calls) as calls, sum(c.run_pages) as pages,
           sum(c.pdf_pages * pr.tokens_per_pdf_page + c.text_tokens) as input_tokens,
           sum(c.calls * 500) as output_tokens,
           sum(
             case when pr.long_prompt_threshold_tokens is not null
                       and c.pages_per_call * pr.tokens_per_pdf_page + c.text_tokens / c.calls > pr.long_prompt_threshold_tokens
                  then (c.pdf_pages * pr.tokens_per_pdf_page + c.text_tokens) * pr.long_input_usd_per_mtok
                       + c.calls * 500 * pr.long_output_usd_per_mtok
                  else (c.pdf_pages * pr.tokens_per_pdf_page + c.text_tokens) * pr.input_usd_per_mtok
                       + c.calls * 500 * pr.output_usd_per_mtok
             end) / 1e6
             + sum(c.run_pages * pr.extra_usd_per_pdf_page) as usd
      from estimated_calls c cross join prices pr
     group by 1, 2, 3
    union all
    select m.user_id, m.month, pr.id, 'medido',
           count(distinct m.run_id), count(*), round(sum(m.pdf_pages))::bigint,
           sum(m.input_tokens + m.pdf_pages * (pr.tokens_per_pdf_page - 258)),
           sum(m.output_tokens),
           sum(
             case when pr.long_prompt_threshold_tokens is not null
                       and m.input_tokens + m.pdf_pages * (pr.tokens_per_pdf_page - 258) > pr.long_prompt_threshold_tokens
                  then (m.input_tokens + m.pdf_pages * (pr.tokens_per_pdf_page - 258)) * pr.long_input_usd_per_mtok
                       + m.output_tokens * pr.long_output_usd_per_mtok
                  else (m.input_tokens + m.pdf_pages * (pr.tokens_per_pdf_page - 258)) * pr.input_usd_per_mtok
                       + m.output_tokens * pr.output_usd_per_mtok
             end) / 1e6
             + sum(m.pdf_pages * pr.extra_usd_per_pdf_page)
      from measured m cross join prices pr
     group by 1, 2, 3
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'generated_at', now(),
    'scope', case when v_all then 'todos' else 'proprio' end,
    'prices', coalesce((select jsonb_agg(to_jsonb(pr) order by pr.sort_order) from prices pr), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'month', c.month,
               'user_id', c.user_id,
               'email', ua.email,
               'campus_uasg', coalesce(ua.campus_uasg, '158366'),
               'price_id', c.price_id,
               'basis', c.basis,
               'runs', c.runs,
               'calls', c.calls,
               'pages', c.pages,
               'input_tokens', round(c.input_tokens),
               'output_tokens', round(c.output_tokens),
               'usd', round(c.usd::numeric, 4))
             order by c.month, ua.email, c.price_id)
        from costs c
        left join users_all ua on ua.user_id = c.user_id), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_ai_cost_simulation(date, date) from public, anon;
grant execute on function public.get_ai_cost_simulation(date, date) to authenticated;
