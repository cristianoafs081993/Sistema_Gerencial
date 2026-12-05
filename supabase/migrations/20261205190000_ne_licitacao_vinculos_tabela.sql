-- As consultas "empenhos ligados ao pregão" (licitacao_pncp_execucao) e
-- "empenhos ligados à ata" (ata_registro_precos_empenhos) liam a view
-- ne_licitacao_vinculos, que a cada chamada varre todos os empenhos com
-- expressões regulares e todos os contratos da API. Com o banco "frio" isso
-- passava do limite de 8 s do papel authenticated e a tela recebia HTTP 500.
--
-- Agora o resultado da view fica guardado numa tabela com o mesmo nome e as
-- mesmas colunas, recalculada depois do sync noturno de contratos. As duas
-- funções continuam iguais: elas leem public.ne_licitacao_vinculos por nome.

-- 1. A view vira a "fonte" do cálculo e deixa de ser lida pelo app.
alter view public.ne_licitacao_vinculos rename to ne_licitacao_vinculos_fonte;
revoke all on public.ne_licitacao_vinculos_fonte from anon, authenticated;

-- 2. Tabela com o resultado.
create table public.ne_licitacao_vinculos (
  origem text,
  uasg_compra text,
  numero_compra text,
  ano_compra integer,
  modalidade_codigo text,
  numero_item text,
  fornecedor_ni text,
  ug_emitente text,
  ug_origem text,
  empenho text,
  data_emissao date,
  quantidade numeric,
  valor_item numeric,
  valor_instrumento numeric,
  contrato_numero text,
  atualizado_em timestamptz not null default now()
);

comment on table public.ne_licitacao_vinculos is
  'Vínculos NE × licitação (pregão/ata), calculados a partir de ne_licitacao_vinculos_fonte por refresh_ne_licitacao_vinculos(). Recalculada diariamente às 08:00 UTC, depois do sync de contratos.';

create index ne_licitacao_vinculos_compra_idx
  on public.ne_licitacao_vinculos (uasg_compra, ano_compra, modalidade_codigo);
create index ne_licitacao_vinculos_empenho_idx
  on public.ne_licitacao_vinculos (ug_emitente, empenho);

-- Mesma visibilidade que a view tinha (select para anon e authenticated).
alter table public.ne_licitacao_vinculos enable row level security;
create policy ne_licitacao_vinculos_select on public.ne_licitacao_vinculos
  for select to anon, authenticated using (true);
revoke all on public.ne_licitacao_vinculos from anon, authenticated;
grant select on public.ne_licitacao_vinculos to anon, authenticated;

-- 3. Recalcula a tabela inteira (cerca de 3 s; algumas centenas de linhas).
create or replace function public.refresh_ne_licitacao_vinculos()
returns integer
language plpgsql
security definer
set search_path = public
set statement_timeout = '120s'
as $$
declare
  v_total integer;
begin
  delete from public.ne_licitacao_vinculos;
  insert into public.ne_licitacao_vinculos (
    origem, uasg_compra, numero_compra, ano_compra, modalidade_codigo, numero_item,
    fornecedor_ni, ug_emitente, ug_origem, empenho, data_emissao, quantidade,
    valor_item, valor_instrumento, contrato_numero
  )
  select
    origem, uasg_compra, numero_compra, ano_compra, modalidade_codigo, numero_item,
    fornecedor_ni, ug_emitente, ug_origem, empenho, data_emissao, quantidade,
    valor_item, valor_instrumento, contrato_numero
  from public.ne_licitacao_vinculos_fonte;
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

revoke all on function public.refresh_ne_licitacao_vinculos() from public, anon, authenticated;

select public.refresh_ne_licitacao_vinculos();

-- 4. Agenda: 08:00 UTC (05:00 em Brasília), depois da última parte do sync
-- de contratos (158369 parte 3, às 07:40 UTC).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'refresh-ne-licitacao-vinculos-daily') then
    perform cron.unschedule('refresh-ne-licitacao-vinculos-daily');
  end if;
  perform cron.schedule(
    'refresh-ne-licitacao-vinculos-daily',
    '0 8 * * *',
    'select public.refresh_ne_licitacao_vinculos();'
  );
end
$$;
