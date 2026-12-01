-- Atas de Registro de Precos: saldo oficial por item e unidade + sincronizacao automatica.
--
-- A API de ARP (Dados Abertos Compras.gov, /modulo-arp/3_consultarUnidadesItem) devolve por unidade:
--   quantidadeRegistrada, saldoRemanejamentoEmpenho, saldoAdesoes, aceitaAdesao, qtdLimiteAdesao, tipoUnidade.
-- O mapper antigo procurava quantidadeAutorizada/quantidadeUtilizada/saldoQuantidade (inexistentes), por isso
-- as colunas tipadas ficaram nulas. A view le primeiro o raw_data e cai para as colunas tipadas.

create or replace function public.atas_rp_numeric(value text)
returns numeric
language sql
immutable
as $$
  select case
    when value is null or btrim(value) = '' then null
    when btrim(value) ~ '^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$' then btrim(value)::numeric
    else null
  end
$$;

drop view if exists public.atas_registro_precos_itens_saldo;
create view public.atas_registro_precos_itens_saldo
with (security_invoker = true)
as
select
  base.*,
  case
    when base.quantidade_registrada > 0 and base.saldo_empenho is not null
      then round(base.saldo_empenho / base.quantidade_registrada, 4)
  end as percentual_saldo,
  case
    when base.saldo_empenho is not null and base.valor_unitario is not null
      then round(base.saldo_empenho * base.valor_unitario, 2)
  end as valor_saldo
from (
select
  coalesce(unidades.unidade_item_key, itens.item_key) as linha_key,
  itens.item_key,
  itens.ata_key,
  atas.numero_ata,
  atas.numero_compra,
  atas.ano_compra,
  atas.unidade_gerenciadora_codigo,
  atas.unidade_gerenciadora_nome,
  atas.objeto,
  atas.data_assinatura,
  atas.data_vigencia_inicial,
  atas.data_vigencia_final,
  (atas.data_vigencia_final::date - current_date) as dias_para_vencer,
  (atas.data_vigencia_final is null or atas.data_vigencia_final::date >= current_date) as vigente,
  atas.raw_data->>'linkAtaPNCP' as link_ata_pncp,
  atas.raw_data->>'linkCompraPNCP' as link_compra_pncp,
  itens.numero_item,
  itens.codigo_item,
  itens.tipo_item,
  itens.descricao_item,
  itens.fornecedor_nome,
  itens.fornecedor_ni,
  itens.valor_unitario,
  itens.quantidade_homologada,
  public.atas_rp_numeric(itens.raw_data->>'maximoAdesao') as maximo_adesao,
  unidades.unidade_codigo,
  unidades.unidade_nome,
  coalesce(nullif(unidades.raw_data->>'tipoUnidade', ''), case when unidades.unidade_codigo is not null then 'PARTICIPANTE' end) as tipo_unidade,
  coalesce(public.atas_rp_numeric(unidades.raw_data->>'quantidadeRegistrada'), unidades.quantidade_autorizada) as quantidade_registrada,
  coalesce(public.atas_rp_numeric(unidades.raw_data->>'saldoRemanejamentoEmpenho'), unidades.saldo_quantidade) as saldo_empenho,
  public.atas_rp_numeric(unidades.raw_data->>'saldoAdesoes') as saldo_adesoes,
  case lower(coalesce(unidades.raw_data->>'aceitaAdesao', ''))
    when 'true' then true
    when 'false' then false
    else null
  end as aceita_adesao,
  unidades.updated_at as unidade_atualizada_em,
  itens.updated_at as item_atualizado_em
from public.atas_registro_precos_itens itens
join public.atas_registro_precos atas on atas.ata_key = itens.ata_key
left join public.atas_registro_precos_unidades unidades on unidades.item_key = itens.item_key
) base;

comment on view public.atas_registro_precos_itens_saldo is
  'Uma linha por item de ata e unidade (gerenciadora ou participante) com o saldo oficial do Compras.gov. Itens sem unidades sincronizadas aparecem uma vez com unidade nula.';

grant select on public.atas_registro_precos_itens_saldo to authenticated, anon;

create index if not exists idx_atas_rp_unidades_item
  on public.atas_registro_precos_unidades (item_key);

create index if not exists idx_atas_rp_itens_codigo
  on public.atas_registro_precos_itens (codigo_item);

-- Indicadores da tela de Atas para uma unidade (campus).
create or replace function public.atas_registro_precos_indicadores(p_unidade text)
returns jsonb
language sql
stable
security invoker
as $$
  with linhas as (
    select *
    from public.atas_registro_precos_itens_saldo
    where unidade_codigo = p_unidade
      and vigente
  )
  select jsonb_build_object(
    'atasVigentes', (select count(distinct ata_key) from linhas),
    'itensComSaldo', (select count(*) from linhas where coalesce(saldo_empenho, 0) > 0),
    'itensSaldoBaixo', (
      select count(*) from linhas
      where saldo_empenho > 0
        and percentual_saldo < 0.2
    ),
    'atasVencendo90', (select count(distinct ata_key) from linhas where dias_para_vencer between 0 and 90),
    'valorSaldo', (
      select coalesce(sum(valor_saldo), 0) from linhas where saldo_empenho > 0
    )
  )
$$;

grant execute on function public.atas_registro_precos_indicadores(text) to authenticated, anon;

-- Sincronizacao automatica: a cada 30 minutos a function processa as UASGs IFRN
-- com sincronizacao mais antiga (modo "rotate"), incluindo unidades e saldos.
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('sync-atas-registro-precos-rotativo')
where exists (
  select 1 from cron.job where jobname = 'sync-atas-registro-precos-rotativo'
);

select cron.schedule(
  'sync-atas-registro-precos-rotativo',
  '*/30 * * * *',
  $$
  select net.http_post(
    url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-atas-registro-precos',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"source": "supabase-cron-rotate", "mode": "rotate"}'::jsonb,
    timeout_milliseconds := 600000
  );
  $$
);
