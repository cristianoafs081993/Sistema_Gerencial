-- Vínculo NE -> licitação passa a incluir as NEs registradas dentro de contratos do Contratos.gov
-- (contratos_api_empenhos). Antes só entravam as NEs registradas como instrumento "Empenho", e
-- pregões que viraram contrato (ex.: 00001/2026 da 158366 -> Contrato 00222/2026) ficavam sem NE.
-- A view ganha a coluna contrato_numero (no fim, por causa do create or replace) e as funções
-- devolvem "contrato".

create or replace view public.ne_licitacao_vinculos
with (security_invoker = true)
as
with exatos as (
  select
    'exato'::text as origem,
    nullif(c.raw_data->>'unidade_compra', '') as uasg_compra,
    split_part(c.raw_data->>'licitacao_numero', '/', 1) as numero_compra,
    split_part(c.raw_data->>'licitacao_numero', '/', 2)::integer as ano_compra,
    case c.raw_data->>'modalidade' when 'Pregão' then '05' when 'Dispensa' then '06' else 'xx' end as modalidade_codigo,
    nullif(i.numero_item_compra, '') as numero_item,
    regexp_replace(coalesce(c.fornecedor_documento, ''), '\D', '', 'g') as fornecedor_ni,
    coalesce(nullif(c.unidade_codigo, ''), nullif(c.unidade_origem_codigo, '')) as ug_emitente,
    nullif(c.unidade_origem_codigo, '') as ug_origem,
    c.numero as empenho,
    case when c.raw_data->>'data_assinatura' ~ '^\d{4}-\d{2}-\d{2}'
      then left(c.raw_data->>'data_assinatura', 10)::date end as data_emissao,
    i.quantidade,
    i.valor_total as valor_item,
    c.valor_global as valor_instrumento,
    null::text as contrato_numero
  from public.contratos_api c
  left join public.contratos_api_itens i on i.contrato_api_id = c.id
  where c.raw_data->>'tipo' = 'Empenho'
    and coalesce(c.raw_data->>'licitacao_numero', '') ~ '^\d{1,5}/\d{4}$'
  union all
  -- NEs registradas dentro de contratos (e outros instrumentos) do Contratos.gov: a licitação vem do contrato.
  select
    'exato'::text,
    nullif(c.raw_data->>'unidade_compra', ''),
    split_part(c.raw_data->>'licitacao_numero', '/', 1),
    split_part(c.raw_data->>'licitacao_numero', '/', 2)::integer,
    case c.raw_data->>'modalidade' when 'Pregão' then '05' when 'Dispensa' then '06' else 'xx' end,
    null::text,
    regexp_replace(coalesce(c.fornecedor_documento, ''), '\D', '', 'g'),
    coalesce(nullif(ce.unidade_gestora, ''), nullif(c.unidade_codigo, '')),
    nullif(c.unidade_codigo, ''),
    ce.numero,
    ce.data_emissao,
    null::numeric,
    null::numeric,
    ce.valor_empenhado,
    c.numero
  from public.contratos_api c
  join public.contratos_api_empenhos ce on ce.contrato_api_id = c.id
  where coalesce(c.raw_data->>'tipo', '') <> 'Empenho'
    and coalesce(c.raw_data->>'licitacao_numero', '') ~ '^\d{1,5}/\d{4}$'
    and ce.numero ~ '^\d{4}NE\d{6}$'
),
textos as (
  select
    e.campus_uasg,
    e.numero,
    e.valor,
    regexp_replace(coalesce(e.favorecido_documento, ''), '\D', '', 'g') as fornecedor_ni,
    translate(upper(coalesce(e.descricao, '')), 'ÃÁÀÂÉÊÍÓÔÕÚÇº°', 'AAAAEEIOOOUC') as texto
  from public.empenhos e
  where e.descricao ~* '(preg|srp|registro de pre|\mpe\M)'
),
provaveis as (
  select
    'provavel'::text as origem,
    m[3] as uasg_compra,
    lpad(m[1], 5, '0') as numero_compra,
    m[2]::integer as ano_compra,
    '05'::text as modalidade_codigo,
    case when it[1] is not null then lpad(it[1], 5, '0') end as numero_item,
    t.fornecedor_ni,
    t.campus_uasg as ug_emitente,
    null::text as ug_origem,
    t.numero as empenho,
    null::date as data_emissao,
    null::numeric as quantidade,
    null::numeric as valor_item,
    t.valor as valor_instrumento,
    null::text as contrato_numero
  from textos t
  cross join lateral regexp_match(
    t.texto,
    '(?:PREGAO(?: ELETRONICO)?(?: SRP)?|\mPE|\mSRP|REGISTRO DE PRECOS)\s*(?:N[O.]?\s*)?(?:O\s+)?(\d{1,5})/(\d{4})[\s,:()-]*(?:UASG|UG)[\s:-]*(\d{6})'
  ) m
  left join lateral regexp_match(t.texto, '\mITE(?:M|NS)\s+(\d{1,5})\M') it on true
  where m is not null
    and not exists (
    select 1 from exatos x
    where x.empenho = t.numero and t.campus_uasg in (x.ug_emitente, x.ug_origem)
  )
)
select * from exatos
union all
select * from provaveis;

grant select on public.ne_licitacao_vinculos to authenticated, anon;

create or replace function public.ata_registro_precos_empenhos(p_ata_key text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with ata as (
    select
      a.ata_key,
      a.unidade_gerenciadora_codigo,
      lpad(ltrim(coalesce(a.numero_compra, ''), '0'), 5, '0') as numero_compra,
      a.ano_compra,
      coalesce(nullif(lpad(regexp_replace(coalesce(a.modalidade_codigo, ''), '\D', '', 'g'), 2, '0'), '00'), '05') as modalidade_codigo
    from public.atas_registro_precos a
    where a.ata_key = p_ata_key
  ),
  fornecedores as (
    select distinct i.fornecedor_ni from public.atas_registro_precos_itens i where i.ata_key = p_ata_key
  ),
  itens as (
    select i.numero_item from public.atas_registro_precos_itens i where i.ata_key = p_ata_key
  ),
  vinculos as (
    select distinct on (v.ug_emitente, v.empenho, coalesce(v.numero_item, ''))
      v.*
    from public.ne_licitacao_vinculos v
    join ata on v.uasg_compra = ata.unidade_gerenciadora_codigo
      and lpad(ltrim(v.numero_compra, '0'), 5, '0') = ata.numero_compra
      and v.ano_compra = ata.ano_compra
      and v.modalidade_codigo = ata.modalidade_codigo
    where v.fornecedor_ni in (select fornecedor_ni from fornecedores)
      and (v.numero_item is null or v.numero_item in (select numero_item from itens))
    order by v.ug_emitente, v.empenho, coalesce(v.numero_item, ''), v.origem, v.contrato_numero nulls last
  ),
  vinculos_limpos as (
    select v.* from vinculos v
    where v.numero_item is not null
       or not exists (
         select 1 from vinculos o
         where o.ug_emitente = v.ug_emitente and o.empenho = v.empenho and o.numero_item is not null
       )
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'numeroItem', v.numero_item,
    'empenho', v.empenho,
    'ugEmitente', v.ug_emitente,
    'origem', v.origem,
    'contrato', (select max(x.contrato_numero) from vinculos x where x.ug_emitente = v.ug_emitente and x.empenho = v.empenho),
    'dataEmissao', v.data_emissao,
    'quantidade', v.quantidade,
    'valorItem', v.valor_item,
    'valorEmpenho', coalesce(e.valor, v.valor_instrumento),
    'valorLiquidado', coalesce(e.valor_liquidado_oficial, e.valor_liquidado),
    'valorPago', e.valor_pago_oficial,
    'naBaseSiafi', e.id is not null
  ) order by v.numero_item nulls last, v.empenho), '[]'::jsonb)
  from vinculos_limpos v
  left join lateral (
    select e.* from public.empenhos e
    where e.numero = v.empenho and e.campus_uasg in (v.ug_emitente, v.ug_origem)
    limit 1
  ) e on true
$$;

grant execute on function public.ata_registro_precos_empenhos(text) to authenticated, anon;

create or replace function public.licitacao_pncp_execucao(p_numero_controle text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with lic as (
    select
      uasg_codigo,
      lpad(ltrim(coalesce(numero_compra, ''), '0'), 5, '0') as numero_compra,
      ano_compra,
      valor_total_homologado
    from public.licitacoes_pncp
    where numero_controle_pncp = p_numero_controle
    limit 1
  ),
  vinculos as (
    select distinct on (v.ug_emitente, v.empenho)
      v.empenho, v.ug_emitente, v.ug_origem, v.origem, v.data_emissao, v.valor_instrumento, v.contrato_numero
    from public.ne_licitacao_vinculos v
    join lic on v.uasg_compra = lic.uasg_codigo
      and lpad(ltrim(v.numero_compra, '0'), 5, '0') = lic.numero_compra
      and v.ano_compra = lic.ano_compra
      and v.modalidade_codigo = '05'
    where lic.numero_compra <> '00000'
    order by v.ug_emitente, v.empenho, v.origem, v.contrato_numero nulls last
  ),
  nes as (
    select
      v.empenho,
      v.ug_emitente,
      v.origem,
      v.contrato_numero,
      v.data_emissao,
      coalesce(e.valor, v.valor_instrumento) as valor,
      e.descricao as observacao,
      e.favorecido_nome,
      coalesce(e.valor_liquidado_oficial, e.valor_liquidado) as valor_liquidado,
      e.valor_pago_oficial as valor_pago,
      (e.id is not null) as na_base_local
    from vinculos v
    left join lateral (
      select e.* from public.empenhos e
      where e.numero = v.empenho and e.campus_uasg in (v.ug_emitente, v.ug_origem)
      limit 1
    ) e on true
  )
  select jsonb_build_object(
    'fonte', 'Contratos.gov (NE registrada como instrumento ou dentro do contrato) e descrição da NE no SIAFI',
    'sincronizadoEm', null,
    'valorHomologado', (select valor_total_homologado from lic),
    'empenhado', coalesce((select sum(valor) from nes), 0),
    'liquidado', coalesce((select sum(valor_liquidado) from nes), 0),
    'pago', coalesce((select sum(valor_pago) from nes), 0),
    'empenhos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'empenho', empenho,
        'empenhoResumido', empenho,
        'ugEmitente', ug_emitente,
        'origem', origem,
        'contrato', contrato_numero,
        'dataEmissao', data_emissao,
        'valor', valor,
        'observacao', observacao,
        'favorecidoNome', favorecido_nome,
        'valorLiquidado', valor_liquidado,
        'valorPago', valor_pago,
        'naBaseLocal', na_base_local
      ) order by data_emissao desc nulls last, empenho desc)
      from nes
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.licitacao_pncp_execucao(text) to authenticated, anon;
