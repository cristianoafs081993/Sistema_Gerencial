-- Questionário de diagnóstico da implantação do SIAGES nos campi.
--
-- Fluxo: cada servidor responde uma vez em /diagnostico (pode reenviar para corrigir: a
-- resposta é única por usuário). O superadmin acompanha em /diagnostico/resultados.
-- Perguntas e ids das opções: src/lib/diagnosticoImplantacao.ts.

-- ---------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------
-- user_id sem FK: a resposta continua no histórico mesmo se o usuário for excluído.
create table if not exists public.diagnostico_implantacao_respostas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null unique,
  user_email text,
  org_id uuid,
  campus_uasg text not null check (campus_uasg ~ '^[0-9]{6}$'),
  setor text not null check (char_length(setor) between 1 and 40),
  tempo_servico text check (tempo_servico is null or char_length(tempo_servico) <= 20),
  familiaridade smallint check (familiaridade is null or familiaridade between 1 and 5),
  atalhos text check (atalhos is null or char_length(atalhos) <= 20),
  dores jsonb not null default '{}'::jsonb check (jsonb_typeof(dores) = 'object'),
  tarefas_repetitivas text[] not null default '{}' check (cardinality(tarefas_repetitivas) <= 3),
  -- paleta: { <tarefa>: { vezes: índice em VEZES_POR_DIA, minutos: índice em MINUTOS_POR_VEZ ou null } }
  paleta jsonb not null default '{}'::jsonb check (jsonb_typeof(paleta) = 'object'),
  prioridades text[] not null default '{}' check (cardinality(prioridades) <= 3),
  fontes text[] not null default '{}' check (cardinality(fontes) <= 12),
  horas_planilhas text check (horas_planilhas is null or char_length(horas_planilhas) <= 20),
  relacao_siages text check (relacao_siages is null or char_length(relacao_siages) <= 20),
  relacao_extensao text check (relacao_extensao is null or char_length(relacao_extensao) <= 20),
  formatos text[] not null default '{}' check (cardinality(formatos) <= 3),
  turno text check (turno is null or char_length(turno) <= 20),
  dedicacao text check (dedicacao is null or char_length(dedicacao) <= 20),
  tarefa_manual text check (tarefa_manual is null or char_length(tarefa_manual) <= 800),
  observacoes text check (observacoes is null or char_length(observacoes) <= 800)
);

create index if not exists diagnostico_implantacao_campus_idx
  on public.diagnostico_implantacao_respostas (campus_uasg);

comment on table public.diagnostico_implantacao_respostas is
  'Questionário de diagnóstico aplicado antes das capacitações do SIAGES. Uma resposta por usuário; autor vê e corrige a sua, superadmin vê todas.';

-- ---------------------------------------------------------------
-- 2. Preenchimento automático e proteção dos campos
-- ---------------------------------------------------------------
create or replace function public.diagnostico_implantacao_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    if new.user_id is null then
      raise exception 'Sessão expirada.' using errcode = '42501';
    end if;
    new.created_at := now();
  else
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.user_email := nullif(auth.jwt() ->> 'email', '');
  new.org_id := public.current_user_org_id();
  new.tarefa_manual := nullif(btrim(coalesce(new.tarefa_manual, '')), '');
  new.observacoes := nullif(btrim(coalesce(new.observacoes, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.diagnostico_implantacao_before_write() from public, anon, authenticated;

drop trigger if exists diagnostico_implantacao_before_write on public.diagnostico_implantacao_respostas;
create trigger diagnostico_implantacao_before_write
  before insert or update on public.diagnostico_implantacao_respostas
  for each row execute function public.diagnostico_implantacao_before_write();

-- ---------------------------------------------------------------
-- 3. RLS: autor envia, lê e corrige a própria; superadmin lê e apaga todas
-- ---------------------------------------------------------------
alter table public.diagnostico_implantacao_respostas enable row level security;

revoke all on public.diagnostico_implantacao_respostas from anon, authenticated;
grant select, insert, update, delete on public.diagnostico_implantacao_respostas to authenticated;

drop policy if exists diagnostico_implantacao_insert_own on public.diagnostico_implantacao_respostas;
create policy diagnostico_implantacao_insert_own on public.diagnostico_implantacao_respostas
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists diagnostico_implantacao_update_own on public.diagnostico_implantacao_respostas;
create policy diagnostico_implantacao_update_own on public.diagnostico_implantacao_respostas
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists diagnostico_implantacao_select_own_or_superadmin on public.diagnostico_implantacao_respostas;
create policy diagnostico_implantacao_select_own_or_superadmin on public.diagnostico_implantacao_respostas
  for select to authenticated using (user_id = auth.uid() or public.is_superadmin_jwt());

drop policy if exists diagnostico_implantacao_delete_superadmin on public.diagnostico_implantacao_respostas;
create policy diagnostico_implantacao_delete_superadmin on public.diagnostico_implantacao_respostas
  for delete to authenticated using (public.is_superadmin_jwt());
