-- Persistencia e sincronizacao rotineira (pg_cron) para Contratacoes Diretas (Lei 14.133) e PCA (PNCP + PGC)
-- Evita chamadas ao vivo no PNCP/Compras.gov ao abrir as paginas e elimina erros HTTP 429.

-- ============================================================================
-- 1. CONTRATACOES DIRETAS / LEI 14.133
-- ============================================================================
create table if not exists public.contratacoes_14133_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'partial_success', 'error')),
  orgao_cnpj text not null default '10877412000168',
  ano integer not null,
  modalidades integer[] not null default '{}'::integer[],
  total_contratacoes integer not null default 0,
  total_itens integer not null default 0,
  total_resultados integer not null default 0,
  warnings text[] not null default '{}'::text[],
  error_message text,
  source text not null default 'manual'
);

create index if not exists idx_contratacoes_14133_sync_runs_ano_started
  on public.contratacoes_14133_sync_runs (ano, started_at desc);

create table if not exists public.contratacoes_14133 (
  key text primary key,
  orgao_cnpj text not null,
  ano_compra integer not null,
  uasg_codigo text,
  modalidade_id integer,
  numero_controle_pncp text,
  id_compra text,
  enquadramento_art75 text,
  data_publicacao_pncp timestamptz,
  valor_total_estimado numeric(16, 2),
  valor_total_homologado numeric(16, 2),
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_contratacoes_14133_filtro
  on public.contratacoes_14133 (orgao_cnpj, ano_compra, modalidade_id, uasg_codigo);

create index if not exists idx_contratacoes_14133_pub
  on public.contratacoes_14133 (ano_compra, data_publicacao_pncp desc);

create table if not exists public.contratacoes_14133_itens (
  key text primary key,
  orgao_cnpj text not null,
  ano_compra integer not null,
  uasg_codigo text,
  id_compra text,
  numero_controle_pncp text,
  numero_item integer,
  codigo_pdm text,
  codigo_classe text,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_contratacoes_14133_itens_ano_uasg
  on public.contratacoes_14133_itens (ano_compra, uasg_codigo);

create index if not exists idx_contratacoes_14133_itens_pncp
  on public.contratacoes_14133_itens (numero_controle_pncp);

create index if not exists idx_contratacoes_14133_itens_id_compra
  on public.contratacoes_14133_itens (id_compra);

create table if not exists public.contratacoes_14133_resultados (
  key text primary key,
  orgao_cnpj text not null,
  ano_compra integer not null,
  uasg_codigo text,
  id_compra text,
  numero_controle_pncp text,
  ni_fornecedor text,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_contratacoes_14133_resultados_ano_uasg
  on public.contratacoes_14133_resultados (ano_compra, uasg_codigo);

create index if not exists idx_contratacoes_14133_resultados_fornecedor
  on public.contratacoes_14133_resultados (ni_fornecedor, ano_compra);

create index if not exists idx_contratacoes_14133_resultados_pncp
  on public.contratacoes_14133_resultados (numero_controle_pncp);

create index if not exists idx_contratacoes_14133_resultados_id_compra
  on public.contratacoes_14133_resultados (id_compra);

-- ============================================================================
-- 2. PCA (PNCP + PGC)
-- ============================================================================
create table if not exists public.pca_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'partial_success', 'error')),
  orgao_cnpj text not null default '10877412000168',
  ano integer not null,
  total_unidades integer not null default 0,
  total_itens integer not null default 0,
  origens jsonb not null default '{}'::jsonb,
  agregacao jsonb,
  warnings text[] not null default '{}'::text[],
  error_message text,
  source text not null default 'manual'
);

create index if not exists idx_pca_sync_runs_ano_started
  on public.pca_sync_runs (ano, started_at desc);

create table if not exists public.pca_unidades (
  key text primary key,
  orgao_cnpj text not null,
  ano_pca integer not null,
  codigo_uasg text not null,
  sequencial_pca integer,
  numero_controle_pncp text,
  url_pncp text,
  quantidade_itens integer not null default 0,
  valor_total numeric(16, 2) not null default 0,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pca_unidades_ano_uasg
  on public.pca_unidades (orgao_cnpj, ano_pca, codigo_uasg);

create table if not exists public.pca_itens (
  key text primary key,
  orgao_cnpj text not null,
  ano_pca integer not null,
  codigo_uasg text not null,
  fonte text not null,
  numero_item_pncp integer,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pca_itens_ano_uasg
  on public.pca_itens (orgao_cnpj, ano_pca, codigo_uasg);

-- ============================================================================
-- 3. RLS (somente leitura para usuarios autenticados; escrita via service_role)
-- ============================================================================
alter table public.contratacoes_14133_sync_runs enable row level security;
alter table public.contratacoes_14133 enable row level security;
alter table public.contratacoes_14133_itens enable row level security;
alter table public.contratacoes_14133_resultados enable row level security;
alter table public.pca_sync_runs enable row level security;
alter table public.pca_unidades enable row level security;
alter table public.pca_itens enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'contratacoes_14133_sync_runs',
    'contratacoes_14133',
    'contratacoes_14133_itens',
    'contratacoes_14133_resultados',
    'pca_sync_runs',
    'pca_unidades',
    'pca_itens'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', tbl || '_authenticated_select', tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (true)',
      tbl || '_authenticated_select',
      tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 4. CRONS ROTINEIROS (pg_cron + net.http_post)
-- ============================================================================
do $$
declare
  v_jobid bigint;
begin
  select jobid into v_jobid from cron.job where jobname = 'sync-contratacoes-14133-periodico';
  if v_jobid is not null then
    perform cron.unschedule(v_jobid);
  end if;

  perform cron.schedule(
    'sync-contratacoes-14133-periodico',
    '15 */4 * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-contratacoes-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "sync", "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );

  select jobid into v_jobid from cron.job where jobname = 'sync-pca-compras-diario';
  if v_jobid is not null then
    perform cron.unschedule(v_jobid);
  end if;

  perform cron.schedule(
    'sync-pca-compras-diario',
    '30 7 * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-pgc-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "sync", "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );
end $$;
