-- Simulação de custo da IA por função.
-- Todas as funções que chamam o Gemini passam a gravar os tokens em ai_usage_events
-- (antes só a extração de PDF). A simulação agora devolve a função de cada linha
-- (campo "feature"), para a tela mostrar o custo por função. As extrações sem uso
-- medido continuam estimadas e aparecem como "extracao_pdf".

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
    select e.user_id, e.campus_uasg, e.run_id, e.feature,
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
    select c.user_id, c.month, pr.id as price_id, 'estimado' as basis, 'extracao_pdf'::text as feature,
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
     group by 1, 2, 3, 5
    union all
    select m.user_id, m.month, pr.id, 'medido', m.feature,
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
     group by 1, 2, 3, 5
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
               'feature', c.feature,
               'runs', c.runs,
               'calls', c.calls,
               'pages', c.pages,
               'input_tokens', round(c.input_tokens),
               'output_tokens', round(c.output_tokens),
               'usd', round(c.usd::numeric, 4))
             order by c.month, ua.email, c.price_id, c.feature)
        from costs c
        left join users_all ua on ua.user_id = c.user_id), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_ai_cost_simulation(date, date) from public, anon;
grant execute on function public.get_ai_cost_simulation(date, date) to authenticated;
