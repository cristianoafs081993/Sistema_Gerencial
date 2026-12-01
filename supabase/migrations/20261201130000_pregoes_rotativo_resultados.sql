-- Fase 2 (Pregões úteis):
-- 1. Itens e resultados por item dos pregões, gravados pela sincronização.
-- 2. Sincronização rotativa (uma UASG por vez, a cada 10 minutos) no lugar da rotina
--    diária que tentava as 19 UASGs de uma vez e estourava o tempo limite.
-- 3. Indicadores e "o que saiu deste pregão" (atas e contratos) calculados no banco.

alter table public.licitacoes_pncp
  add column if not exists itens_sincronizados_em timestamptz;

create table if not exists public.licitacoes_pncp_itens (
  id uuid primary key default gen_random_uuid(),
  numero_controle_pncp text not null references public.licitacoes_pncp(numero_controle_pncp) on delete cascade,
  numero_item integer not null,
  descricao text,
  material_ou_servico text,
  unidade_medida text,
  quantidade numeric(18, 4),
  valor_unitario_estimado numeric(18, 4),
  valor_total_estimado numeric(18, 2),
  situacao_item text,
  criterio_julgamento text,
  tipo_beneficio text,
  tem_resultado boolean not null default false,
  item_atualizado_em timestamptz,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (numero_controle_pncp, numero_item)
);

create table if not exists public.licitacoes_pncp_resultados (
  id uuid primary key default gen_random_uuid(),
  numero_controle_pncp text not null references public.licitacoes_pncp(numero_controle_pncp) on delete cascade,
  numero_item integer not null,
  sequencial_resultado integer not null default 1,
  fornecedor_ni text,
  fornecedor_nome text,
  porte_fornecedor text,
  quantidade_homologada numeric(18, 4),
  valor_unitario_homologado numeric(18, 4),
  valor_total_homologado numeric(18, 2),
  percentual_desconto numeric(9, 4),
  ordem_classificacao_srp integer,
  data_resultado date,
  situacao text,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (numero_controle_pncp, numero_item, sequencial_resultado)
);

create index if not exists idx_licitacoes_pncp_itens_descricao
  on public.licitacoes_pncp_itens using gin (to_tsvector('portuguese', coalesce(descricao, '')));
create index if not exists idx_licitacoes_pncp_resultados_fornecedor
  on public.licitacoes_pncp_resultados (fornecedor_ni);
create index if not exists idx_licitacoes_pncp_encerramento
  on public.licitacoes_pncp (data_encerramento_proposta);

drop trigger if exists trg_update_licitacoes_pncp_itens_updated_at on public.licitacoes_pncp_itens;
create trigger trg_update_licitacoes_pncp_itens_updated_at
before update on public.licitacoes_pncp_itens
for each row execute function update_updated_at_column();

drop trigger if exists trg_update_licitacoes_pncp_resultados_updated_at on public.licitacoes_pncp_resultados;
create trigger trg_update_licitacoes_pncp_resultados_updated_at
before update on public.licitacoes_pncp_resultados
for each row execute function update_updated_at_column();

alter table public.licitacoes_pncp_itens enable row level security;
alter table public.licitacoes_pncp_resultados enable row level security;

drop policy if exists "Allow read access for all users on licitacoes pncp itens" on public.licitacoes_pncp_itens;
create policy "Allow read access for all users on licitacoes pncp itens"
  on public.licitacoes_pncp_itens for select using (true);

drop policy if exists "Allow read access for all users on licitacoes pncp resultados" on public.licitacoes_pncp_resultados;
create policy "Allow read access for all users on licitacoes pncp resultados"
  on public.licitacoes_pncp_resultados for select using (true);

grant select on public.licitacoes_pncp_itens to authenticated, anon;
grant select on public.licitacoes_pncp_resultados to authenticated, anon;

-- Execuções que ficaram presas em "running" (a função foi encerrada pelo limite de tempo
-- antes de registrar o fim). A própria rotação repete esta limpeza a cada chamada.
update public.licitacoes_pncp_sync_runs
set status = 'error',
    finished_at = coalesce(finished_at, started_at),
    error_message = coalesce(error_message, 'Execução interrompida pelo limite de tempo da função.')
where status = 'running'
  and started_at < now() - interval '15 minutes';

-- Indicadores da tela de Pregões. p_unidade nulo = todo o IFRN.
create or replace function public.licitacoes_pncp_indicadores(p_unidade text default null)
returns jsonb
language sql
stable
set search_path = public
as $$
  with base as (
    select l.*
    from public.licitacoes_pncp l
    where p_unidade is null or l.uasg_codigo = p_unidade
  ),
  homologados_12m as (
    select b.numero_controle_pncp
    from base b
    where coalesce(b.valor_total_homologado, 0) > 0
      and coalesce(b.data_atualizacao_global, b.data_atualizacao, b.data_publicacao_pncp) >= now() - interval '12 months'
  ),
  economia as (
    select
      coalesce(sum(i.valor_total_estimado), 0) as estimado,
      coalesce(sum(r.homologado), 0) as homologado
    from public.licitacoes_pncp_itens i
    join homologados_12m h on h.numero_controle_pncp = i.numero_controle_pncp
    join lateral (
      select sum(res.valor_total_homologado) as homologado
      from public.licitacoes_pncp_resultados res
      where res.numero_controle_pncp = i.numero_controle_pncp
        and res.numero_item = i.numero_item
    ) r on r.homologado is not null
    where i.valor_total_estimado is not null
  )
  select jsonb_build_object(
    'sessoesProximos15Dias', (
      select count(*) from base
      where coalesce(situacao_compra_id, 1) in (1, 4)
        and data_encerramento_proposta between now() and now() + interval '15 days'
    ),
    'recebendoPropostas', (
      select count(*) from base
      where coalesce(situacao_compra_id, 1) = 1
        and data_encerramento_proposta > now()
    ),
    'emJulgamento', (
      select count(*) from base
      where coalesce(situacao_compra_id, 1) = 1
        and data_encerramento_proposta <= now()
        and coalesce(valor_total_homologado, 0) = 0
        and data_encerramento_proposta >= now() - interval '12 months'
    ),
    'homologados12Meses', (select count(*) from homologados_12m),
    'estimadoHomologado12Meses', (select estimado from economia),
    'valorHomologado12Meses', (select homologado from economia)
  );
$$;

grant execute on function public.licitacoes_pncp_indicadores(text) to authenticated, anon;

-- "O que saiu deste pregão": atas geradas e contratos firmados, ligados por chaves
-- estruturadas (UASG + número + ano da compra), nunca por texto livre.
create or replace function public.licitacao_pncp_desdobramentos(p_numero_controle text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with lic as (
    select uasg_codigo, ltrim(coalesce(numero_compra, ''), '0') as numero, ano_compra
    from public.licitacoes_pncp
    where numero_controle_pncp = p_numero_controle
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

grant execute on function public.licitacao_pncp_desdobramentos(text) to authenticated, anon;

-- Troca a rotina diária (19 UASGs numa chamada só) pela rotação.
select cron.unschedule('sync-licitacoes-pncp-daily')
where exists (select 1 from cron.job where jobname = 'sync-licitacoes-pncp-daily');

select cron.unschedule('sync-licitacoes-pncp-rotativo')
where exists (select 1 from cron.job where jobname = 'sync-licitacoes-pncp-rotativo');

select cron.schedule(
  'sync-licitacoes-pncp-rotativo',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-licitacoes-pncp',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"source": "supabase-cron-rotate", "mode": "rotate"}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
