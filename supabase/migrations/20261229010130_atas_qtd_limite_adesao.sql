-- Expoe qtd_limite_adesao (vindo de unidades.raw_data->>'qtdLimiteAdesao') na view
-- atas_registro_precos_itens_saldo, mantendo todas as colunas existentes na mesma ordem.

create or replace view public.atas_registro_precos_itens_saldo
with (security_invoker = true)
as
select
  base.linha_key,
  base.item_key,
  base.ata_key,
  base.numero_ata,
  base.numero_compra,
  base.ano_compra,
  base.unidade_gerenciadora_codigo,
  base.unidade_gerenciadora_nome,
  base.objeto,
  base.data_assinatura,
  base.data_vigencia_inicial,
  base.data_vigencia_final,
  base.dias_para_vencer,
  base.vigente,
  base.link_ata_pncp,
  base.link_compra_pncp,
  base.numero_item,
  base.codigo_item,
  base.tipo_item,
  base.descricao_item,
  base.fornecedor_nome,
  base.fornecedor_ni,
  base.valor_unitario,
  base.quantidade_homologada,
  base.maximo_adesao,
  base.unidade_codigo,
  base.unidade_nome,
  base.tipo_unidade,
  base.quantidade_registrada,
  base.saldo_empenho,
  base.saldo_adesoes,
  base.aceita_adesao,
  base.unidade_atualizada_em,
  base.item_atualizado_em,
  case
    when base.quantidade_registrada > 0 and base.saldo_empenho is not null
      then round(base.saldo_empenho / base.quantidade_registrada, 4)
  end as percentual_saldo,
  case
    when base.saldo_empenho is not null and base.valor_unitario is not null
      then round(base.saldo_empenho * base.valor_unitario, 2)
  end as valor_saldo,
  -- Uma linha por item para a visao do IFRN: a da gerenciadora; sem ela (gerenciadora nao registrou
  -- quantidade), a primeira unidade participante; ou a linha sem unidade quando nada foi sincronizado.
  (
    base.unidade_codigo is null
    or base.tipo_unidade = 'GERENCIADORA'
    or not exists (
      select 1 from public.atas_registro_precos_unidades u2
      where u2.item_key = base.item_key
        and (u2.raw_data->>'tipoUnidade' = 'GERENCIADORA' or u2.unidade_codigo < base.unidade_codigo)
    )
  ) as linha_principal,
  base.qtd_limite_adesao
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
  itens.updated_at as item_atualizado_em,
  public.atas_rp_numeric(unidades.raw_data->>'qtdLimiteAdesao') as qtd_limite_adesao
from public.atas_registro_precos_itens itens
join public.atas_registro_precos atas on atas.ata_key = itens.ata_key
left join public.atas_registro_precos_unidades unidades on unidades.item_key = itens.item_key
) base;

grant select on public.atas_registro_precos_itens_saldo to authenticated, anon;
