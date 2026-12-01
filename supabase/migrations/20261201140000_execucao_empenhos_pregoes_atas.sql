-- Fase 3 (Execução: empenhado x saldo)
-- Pregões: vínculo licitação -> empenho pela chave estruturada do Portal da Transparência
-- (UG + número NNNNNAAAA + modalidade), gravado pelo modo "empenhos" de sync-licitacoes-pncp.
-- Atas: empenhado por campus = (quantidade registrada - saldo para empenho) x valor unitário,
-- direto do saldo oficial da ARP no Compras.gov.

alter table public.licitacoes_pncp
  add column if not exists empenhos_sincronizados_em timestamptz;

create table if not exists public.licitacoes_pncp_empenhos (
  id uuid primary key default gen_random_uuid(),
  numero_controle_pncp text not null references public.licitacoes_pncp(numero_controle_pncp) on delete cascade,
  empenho text not null,
  empenho_resumido text,
  ug_emitente text,
  data_emissao date,
  valor numeric(15, 2),
  observacao text,
  fonte text not null default 'portal-transparencia',
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (numero_controle_pncp, empenho)
);

create index if not exists idx_licitacoes_pncp_empenhos_resumido
  on public.licitacoes_pncp_empenhos (ug_emitente, empenho_resumido);

drop trigger if exists trg_update_licitacoes_pncp_empenhos_updated_at on public.licitacoes_pncp_empenhos;
create trigger trg_update_licitacoes_pncp_empenhos_updated_at
before update on public.licitacoes_pncp_empenhos
for each row execute function update_updated_at_column();

alter table public.licitacoes_pncp_empenhos enable row level security;
drop policy if exists "Allow read access for all users on licitacoes pncp empenhos" on public.licitacoes_pncp_empenhos;
create policy "Allow read access for all users on licitacoes pncp empenhos"
  on public.licitacoes_pncp_empenhos for select using (true);
grant select on public.licitacoes_pncp_empenhos to authenticated, anon;

-- Execução de um pregão: empenhos vinculados, com liquidado/pago do SIAFI quando o empenho
-- também está na base local (`empenhos`, chave campus_uasg + número resumido).
create or replace function public.licitacao_pncp_execucao(p_numero_controle text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with lic as (
    select numero_controle_pncp, valor_total_homologado, empenhos_sincronizados_em
    from public.licitacoes_pncp
    where numero_controle_pncp = p_numero_controle
  ),
  nes as (
    select
      le.empenho,
      le.empenho_resumido,
      le.ug_emitente,
      le.data_emissao,
      le.valor,
      le.observacao,
      e.favorecido_nome,
      coalesce(e.valor_liquidado_oficial, e.valor_liquidado) as valor_liquidado,
      e.valor_pago_oficial as valor_pago,
      (e.id is not null) as na_base_local
    from public.licitacoes_pncp_empenhos le
    left join public.empenhos e
      on e.campus_uasg = le.ug_emitente
     and e.numero = le.empenho_resumido
    where le.numero_controle_pncp = p_numero_controle
  )
  select jsonb_build_object(
    'fonte', 'Portal da Transparência (licitação → empenho)',
    'sincronizadoEm', (select empenhos_sincronizados_em from lic),
    'valorHomologado', (select valor_total_homologado from lic),
    'empenhado', coalesce((select sum(valor) from nes), 0),
    'liquidado', coalesce((select sum(valor_liquidado) from nes), 0),
    'pago', coalesce((select sum(valor_pago) from nes), 0),
    'empenhos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'empenho', empenho,
        'empenhoResumido', empenho_resumido,
        'ugEmitente', ug_emitente,
        'dataEmissao', data_emissao,
        'valor', valor,
        'observacao', observacao,
        'favorecidoNome', favorecido_nome,
        'valorLiquidado', valor_liquidado,
        'valorPago', valor_pago,
        'naBaseLocal', na_base_local
      ) order by data_emissao desc nulls last)
      from nes
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.licitacao_pncp_execucao(text) to authenticated, anon;

-- Indicadores de atas ganham o empenhado do campus.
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
    ),
    'valorEmpenhado', (
      select coalesce(sum(greatest(quantidade_registrada - saldo_empenho, 0) * valor_unitario), 0)
      from linhas
      where saldo_empenho is not null and quantidade_registrada is not null and valor_unitario is not null
    )
  )
$$;

grant execute on function public.atas_registro_precos_indicadores(text) to authenticated, anon;

-- Vínculo pregão -> empenho: a cada 30 minutos (deslocado da rotação de pregões),
-- até 15 pregões homologados, os verificados há mais tempo primeiro.
select cron.unschedule('sync-licitacoes-pncp-empenhos')
where exists (select 1 from cron.job where jobname = 'sync-licitacoes-pncp-empenhos');

select cron.schedule(
  'sync-licitacoes-pncp-empenhos',
  '5,35 * * * *',
  $$
  select net.http_post(
    url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-licitacoes-pncp',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"source": "supabase-cron-empenhos", "mode": "empenhos"}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
