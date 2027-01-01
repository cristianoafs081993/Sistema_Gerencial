-- A tela de Pregões também abre o pregão de outro órgão gerado por uma IRP com participação do IFRN.
-- Ele não entra em licitacoes_pncp (lista, indicadores e agenda são só do IFRN): a compra vem de irp_pregoes,
-- e as duas consultas do detalhe passam a achar por ela os contratos e empenhos do IFRN.
-- Muda só a origem da compra (CTE lic).

create or replace function public.licitacao_pncp_desdobramentos(p_numero_controle text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with lic as (
    select uasg_codigo, ltrim(coalesce(numero_compra, ''), '0') as numero, ano_compra
    from (
      select uasg_codigo, numero_compra, ano_compra, 1 as ordem
      from public.licitacoes_pncp
      where numero_controle_pncp = p_numero_controle
      union all
      select uasg_gerenciadora, substr(id_compra, 9, 5), right(id_compra, 4)::integer, 2
      from public.irp_pregoes
      where numero_controle_pncp = p_numero_controle and id_compra ~ '^\d{17}$'
    ) origem
    order by ordem
    limit 1
  )
  select jsonb_build_object(
    'atas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'ataKey', a.ata_key,
        'numeroAta', a.numero_ata,
        'dataVigenciaInicial', a.data_vigencia_inicial,
        'dataVigenciaFinal', a.data_vigencia_final,
        'vigente', (a.data_vigencia_final is null or a.data_vigencia_final::date >= current_date),
        'linkAtaPncp', a.raw_data->>'linkAtaPNCP',
        'fornecedores', (
          select count(distinct it.fornecedor_ni) from public.atas_registro_precos_itens it where it.ata_key = a.ata_key
        )
      ) order by a.numero_ata)
      from public.atas_registro_precos a, lic
      where a.unidade_gerenciadora_codigo = lic.uasg_codigo
        and a.ano_compra = lic.ano_compra
        and ltrim(coalesce(a.numero_compra, ''), '0') = lic.numero
        and lic.numero <> ''
    ), '[]'::jsonb),
    'contratos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'numero', c.numero,
        'fornecedorNome', c.fornecedor_nome,
        'fornecedorDocumento', c.fornecedor_documento,
        'objeto', c.objeto,
        'valorGlobal', c.valor_global,
        'vigenciaInicio', c.vigencia_inicio,
        'vigenciaFim', c.vigencia_fim,
        'ativo', c.situacao
      ) order by c.numero)
      from public.contratos_api c, lic
      where lic.numero <> ''
        and split_part(coalesce(c.raw_data->>'licitacao_numero', ''), '/', 2) = lic.ano_compra::text
        and ltrim(split_part(coalesce(c.raw_data->>'licitacao_numero', ''), '/', 1), '0') = lic.numero
        and lic.uasg_codigo in (c.raw_data->>'unidade_compra', c.unidade_codigo, c.unidade_origem_codigo)
        and (c.raw_data->>'modalidade' is null or c.raw_data->>'modalidade' ilike '%preg%')
    ), '[]'::jsonb)
  );
$$;

-- Sem valor homologado para o pregão de outro órgão: o total é de todos os participantes,
-- então "a empenhar" não teria sentido.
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
    from (
      select uasg_codigo, numero_compra, ano_compra, valor_total_homologado, 1 as ordem
      from public.licitacoes_pncp
      where numero_controle_pncp = p_numero_controle
      union all
      select uasg_gerenciadora, substr(id_compra, 9, 5), right(id_compra, 4)::integer, null::numeric, 2
      from public.irp_pregoes
      where numero_controle_pncp = p_numero_controle and id_compra ~ '^\d{17}$'
    ) origem
    order by ordem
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
