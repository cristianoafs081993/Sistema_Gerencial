-- Aperfeiçoa a busca textual determinística (sem IA) para evitar falsos positivos de trigrama (ex.: cadeira -> madeira)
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
          2.0 + coalesce(
            case when p.q_text is not null then ts_rank_cd(e.search_tsv, plainto_tsquery('portuguese', p.q_text)) else 0 end,
            0
          )
        when p.q_text is not null then
          coalesce(ts_rank_cd(e.search_tsv, plainto_tsquery('portuguese', p.q_text)), 0) * 3.0
          + case when extensions.unaccent(lower(e.descricao_item)) like '%' || extensions.unaccent(lower(p.q_text)) || '%' then 1.0 else 0 end
          + coalesce(extensions.word_similarity(p.q_text, e.descricao_item), 0) * 0.5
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
          or extensions.unaccent(lower(e.descricao_item)) like '%' || extensions.unaccent(lower(p.q_text)) || '%'
          or extensions.word_similarity(p.q_text, e.descricao_item) >= 0.72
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
