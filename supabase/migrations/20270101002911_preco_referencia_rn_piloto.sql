-- Base própria enxuta de preços homologados (piloto 1 mês · RN · sem IA/embeddings).
-- Mantém compatibilidade com a estrutura anterior de preco_referencia_itens e permite
-- ampliar janela (retentionDays) e escopo (rn -> federal_rn_nordeste -> nacional) sem reescrita.

alter table public.preco_referencia_itens
  add column if not exists codigo_pdm text,
  add column if not exists nome_pdm text;

create index if not exists idx_preco_ref_pdm
  on public.preco_referencia_itens (codigo_pdm)
  where codigo_pdm is not null;

create index if not exists idx_preco_ref_uf_result_date
  on public.preco_referencia_itens (orgao_uf, data_resultado desc);

create or replace function public.ingest_preco_page(
  run_id uuid,
  token uuid,
  page integer,
  records jsonb,
  consulted integer,
  total_pages integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r preco_referencia_sync_runs;
  fresh integer;
  changed integer;
begin
  select * into r from preco_referencia_sync_runs where id = run_id for update;
  if r.id is null or r.lease_token is distinct from token or r.lease_until < now() then
    raise exception 'Lease inválida';
  end if;
  if (r.cursor_data->>'page')::integer <> page then
    raise exception 'Página já processada ou fora de ordem';
  end if;

  with input as (
    select * from jsonb_populate_recordset(null::public.preco_referencia_itens, records)
  ), written as (
    insert into preco_referencia_itens(
      numero_controle_pncp, numero_item, source_id, codigo_item_catalogo, tipo_catalogo,
      codigo_pdm, nome_pdm,
      descricao_item, descricao_detalhada, unidade_medida, quantidade, valor_unitario, valor_total, marca,
      fornecedor_nome, fornecedor_cnpj, orgao_nome, orgao_cnpj, orgao_esfera, orgao_uf, orgao_municipio,
      uasg_codigo, modalidade_nome, ano_compra, numero_compra, data_publicacao_pncp, data_resultado,
      link_pncp, amostra_valida, sync_run_id, price_kind, raw_data
    )
    select
      numero_controle_pncp, numero_item, source_id, codigo_item_catalogo, tipo_catalogo,
      codigo_pdm, nome_pdm,
      descricao_item, descricao_detalhada, unidade_medida, quantidade, valor_unitario, valor_total, marca,
      fornecedor_nome, fornecedor_cnpj, orgao_nome, orgao_cnpj, orgao_esfera, orgao_uf, orgao_municipio,
      uasg_codigo, modalidade_nome, ano_compra, numero_compra, data_publicacao_pncp, data_resultado,
      link_pncp, amostra_valida, run_id, price_kind, coalesce(raw_data, '{}'::jsonb)
    from input
    on conflict(numero_controle_pncp, numero_item) do update set
      codigo_item_catalogo = excluded.codigo_item_catalogo,
      tipo_catalogo = excluded.tipo_catalogo,
      codigo_pdm = coalesce(excluded.codigo_pdm, preco_referencia_itens.codigo_pdm),
      nome_pdm = coalesce(excluded.nome_pdm, preco_referencia_itens.nome_pdm),
      descricao_item = excluded.descricao_item,
      descricao_detalhada = excluded.descricao_detalhada,
      unidade_medida = excluded.unidade_medida,
      quantidade = excluded.quantidade,
      valor_unitario = excluded.valor_unitario,
      valor_total = excluded.valor_total,
      marca = excluded.marca,
      fornecedor_nome = excluded.fornecedor_nome,
      fornecedor_cnpj = excluded.fornecedor_cnpj,
      orgao_nome = excluded.orgao_nome,
      orgao_esfera = excluded.orgao_esfera,
      orgao_uf = excluded.orgao_uf,
      orgao_municipio = coalesce(excluded.orgao_municipio, preco_referencia_itens.orgao_municipio),
      uasg_codigo = excluded.uasg_codigo,
      modalidade_nome = excluded.modalidade_nome,
      data_publicacao_pncp = excluded.data_publicacao_pncp,
      data_resultado = excluded.data_resultado,
      link_pncp = excluded.link_pncp,
      price_kind = excluded.price_kind,
      raw_data = excluded.raw_data,
      sync_run_id = run_id
    returning (xmax = 0) as inserted
  )
  select count(*) filter(where inserted), count(*) filter(where not inserted)
  into fresh, changed
  from written;

  update preco_referencia_sync_runs set
    total_compras_consultadas = total_compras_consultadas + consulted,
    total_itens_ingeridos = total_itens_ingeridos + fresh + changed,
    total_itens_novos = total_itens_novos + fresh,
    total_itens_atualizados = total_itens_atualizados + changed,
    cursor_data = cursor_data || jsonb_build_object('page', page + 1, 'totalPaginas', total_pages),
    lease_until = now() + interval '5 minutes'
  where id = run_id;

  return jsonb_build_object('inserted', fresh, 'updated', changed);
end;
$$;

revoke all on function public.ingest_preco_page(uuid, uuid, integer, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.ingest_preco_page(uuid, uuid, integer, jsonb, integer, integer) to service_role;

create or replace function public.prune_preco_referencia_older_than(p_days integer default 35)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
  v_days integer := greatest(7, least(400, coalesce(p_days, 35)));
begin
  delete from public.preco_referencia_itens
  where coalesce(data_resultado, data_publicacao_pncp) < now() - make_interval(days => v_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_preco_referencia_older_than(integer) from public, anon, authenticated;
grant execute on function public.prune_preco_referencia_older_than(integer) to service_role;

create or replace function public.search_preco_referencia_local(
  query_text text default '',
  filter_catalog_type text default null,
  filter_catalog_code text default null,
  filter_pdm_code text default null,
  filter_uf text default null,
  match_count integer default 100,
  max_lookback_days integer default 365
)
returns setof public.preco_referencia_itens
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with params as (
    select
      nullif(trim(coalesce(query_text, '')), '') as q_text,
      nullif(trim(coalesce(filter_catalog_type, '')), '') as q_type,
      nullif(regexp_replace(coalesce(filter_catalog_code, ''), '\D', '', 'g'), '') as q_code,
      nullif(regexp_replace(coalesce(filter_pdm_code, ''), '\D', '', 'g'), '') as q_pdm,
      nullif(upper(trim(coalesce(filter_uf, ''))), '') as q_uf,
      least(100, greatest(1, coalesce(match_count, 100))) as q_limit,
      least(365, greatest(1, coalesce(max_lookback_days, 365))) as q_days
  ),
  eligible as (
    select i.*
    from public.preco_referencia_itens i
    cross join params p
    where i.amostra_valida
      and i.valor_unitario > 0
      and i.price_kind = 'homologado'
      and coalesce(i.data_resultado, i.data_publicacao_pncp) >= now() - make_interval(days => p.q_days)
      and coalesce(i.data_resultado, i.data_publicacao_pncp) <= now() + interval '1 day'
      and (p.q_type is null or i.tipo_catalogo = p.q_type)
      and (p.q_uf is null or i.orgao_uf = p.q_uf)
      and (p.q_code is null or i.codigo_item_catalogo = p.q_code)
      and (p.q_pdm is null or i.codigo_pdm = p.q_pdm)
  ),
  scored as (
    select
      e.*,
      case
        when p.q_code is not null or p.q_pdm is not null then
          1.0 + coalesce(
            case when p.q_text is not null then extensions.word_similarity(p.q_text, e.descricao_item) else 0 end,
            0
          )
        when p.q_text is not null then
          coalesce(ts_rank_cd(e.search_tsv, plainto_tsquery('portuguese', p.q_text)), 0) * 2.0
          + coalesce(extensions.word_similarity(p.q_text, e.descricao_item), 0)
        else 0.1
      end as relevance
    from eligible e
    cross join params p
    where
      (p.q_code is not null or p.q_pdm is not null)
      or (
        p.q_text is not null
        and (
          e.search_tsv @@ plainto_tsquery('portuguese', p.q_text)
          or e.descricao_item %> p.q_text
          or extensions.word_similarity(p.q_text, e.descricao_item) >= 0.25
        )
      )
  )
  select
    id, source_id, numero_controle_pncp, numero_item, codigo_item_catalogo, tipo_catalogo,
    descricao_item, descricao_detalhada, unidade_medida, quantidade, valor_unitario, valor_total,
    marca, fornecedor_nome, fornecedor_cnpj, orgao_nome, orgao_cnpj, orgao_esfera, orgao_uf,
    orgao_municipio, uasg_codigo, modalidade_nome, ano_compra, numero_compra, processo,
    data_publicacao_pncp, data_resultado, link_pncp, amostra_valida, exclusion_reason,
    embedding, search_tsv, sync_run_id, created_at, updated_at, price_kind, embedding_model,
    raw_data, codigo_pdm, nome_pdm
  from scored
  order by relevance desc, data_resultado desc nulls last, id
  limit (select q_limit from params);
$$;

grant execute on function public.search_preco_referencia_local(text, text, text, text, text, integer, integer) to authenticated, service_role;

create or replace function public.get_preco_referencia_status()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with stats as (
    select
      count(*)::integer as total_itens,
      min(coalesce(data_resultado, data_publicacao_pncp)) as data_min,
      max(coalesce(data_resultado, data_publicacao_pncp)) as data_max,
      coalesce(array_agg(distinct orgao_uf) filter (where orgao_uf is not null), array[]::text[]) as ufs
    from public.preco_referencia_itens
    where amostra_valida and valor_unitario > 0 and price_kind = 'homologado'
  ),
  last_run as (
    select finished_at, escopo, status, data_inicial, data_final
    from public.preco_referencia_sync_runs
    where status in ('completed', 'partial_success')
    order by finished_at desc nulls last, started_at desc
    limit 1
  )
  select jsonb_build_object(
    'total_itens', s.total_itens,
    'data_min', s.data_min,
    'data_max', s.data_max,
    'ufs', s.ufs,
    'last_sync_at', l.finished_at,
    'last_sync_scope', l.escopo,
    'last_sync_status', l.status
  )
  from stats s
  left join last_run l on true;
$$;

grant execute on function public.get_preco_referencia_status() to authenticated, service_role;

drop function if exists public.dispatch_price_sync(text);

create or replace function public.dispatch_price_sync(
  mode text,
  p_scope text default 'rn',
  p_retention_days integer default 35,
  p_ano integer default null,
  p_mes integer default null,
  p_max_pages integer default 25
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  sync_secret text;
  request_id bigint;
  payload jsonb;
begin
  if mode not in ('daily_delta', 'backfill_mensal', 'generate_embeddings') then
    raise exception 'Invalid mode';
  end if;
  if p_scope not in ('rn', 'federal_rn_nordeste', 'nacional') then
    raise exception 'Invalid scope';
  end if;
  select decrypted_secret into sync_secret from vault.decrypted_secrets where name = 'price_sync_secret' limit 1;
  if coalesce(sync_secret, '') = '' then
    raise exception 'Configure price_sync_secret in Vault and PRICE_SYNC_SECRET in Edge secrets';
  end if;

  payload := jsonb_build_object(
    'mode', mode,
    'scope', p_scope,
    'generateEmbeddings', false,
    'compactRawData', true,
    'retentionDays', p_retention_days,
    'maxPages', p_max_pages
  );
  if p_ano is not null then
    payload := payload || jsonb_build_object('ano', p_ano);
  end if;
  if p_mes is not null then
    payload := payload || jsonb_build_object('mes', p_mes);
  end if;

  select net.http_post(
    url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-precos-referencia',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', sync_secret),
    body := payload,
    timeout_milliseconds := 120000
  ) into request_id;

  return request_id;
end;
$$;

revoke all on function public.dispatch_price_sync(text, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.dispatch_price_sync(text, text, integer, integer, integer, integer) to service_role;

do $$
declare v_job record;
begin
  for v_job in
    select jobid from cron.job
    where jobname in (
      'sync-precos-referencia-daily',
      'sync-precos-referencia-resume',
      'sync-precos-referencia-rn-daily',
      'sync-precos-referencia-rn-resume',
      'precos-embeddings-pending'
    )
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'sync-precos-referencia-rn-daily',
  '20 4 * * *',
  $$select public.dispatch_price_sync('daily_delta', 'rn', 35);$$
);

select cron.schedule(
  'sync-precos-referencia-rn-resume',
  '*/10 * * * *',
  $$
  select public.dispatch_price_sync('daily_delta', 'rn', 35)
  where exists (
    select 1 from public.preco_referencia_sync_runs
    where escopo = 'rn'
      and tipo_sync = 'daily_delta'
      and cursor_data->>'version' = '2'
      and status in ('partial_success', 'error', 'running')
      and (lease_until is null or lease_until < now())
  );
  $$
);
