-- Sugestões de melhoria enviadas pelos usuários do SIAGES.
--
-- Fluxo: o usuário envia pelo botão "Sugerir melhoria" do menu lateral (tipo, descrição,
-- captura de tela opcional). A página, o usuário e o campus são preenchidos aqui no banco,
-- para não depender do que o navegador manda. O superadmin acompanha em /sugestoes/recebidas
-- e muda o status (recebida, em análise, feita), com uma resposta opcional que o autor vê
-- em /sugestoes.

-- ---------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------
-- user_id sem FK: a sugestão continua no histórico mesmo se o usuário for excluído.
create table if not exists public.sugestoes_melhoria (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null,
  user_email text,
  org_id uuid,
  campus_uasg text,
  tipo text not null check (tipo in ('ideia', 'problema', 'duvida')),
  descricao text not null check (char_length(btrim(descricao)) between 5 and 4000),
  pagina_path text check (pagina_path is null or char_length(pagina_path) <= 300),
  pagina_nome text check (pagina_nome is null or char_length(pagina_nome) <= 120),
  captura_path text check (captura_path is null or char_length(captura_path) <= 300),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  status text not null default 'recebida' check (status in ('recebida', 'em_analise', 'feita')),
  status_updated_at timestamptz,
  resposta text check (resposta is null or char_length(resposta) <= 2000)
);

create index if not exists sugestoes_melhoria_user_created_idx
  on public.sugestoes_melhoria (user_id, created_at desc);
create index if not exists sugestoes_melhoria_status_created_idx
  on public.sugestoes_melhoria (status, created_at desc);

comment on table public.sugestoes_melhoria is
  'Sugestões de melhoria, problemas e dúvidas enviados pelos usuários. Autor vê as próprias; superadmin vê e trata todas.';

-- ---------------------------------------------------------------
-- 2. Preenchimento automático e proteção dos campos
-- ---------------------------------------------------------------
create or replace function public.sugestoes_melhoria_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    -- Quem envia, de onde e com qual status: sempre definido pelo banco.
    new.user_id := auth.uid();
    if new.user_id is null then
      raise exception 'Sessão expirada.' using errcode = '42501';
    end if;
    new.user_email := nullif(auth.jwt() ->> 'email', '');
    new.org_id := public.current_user_org_id();
    new.campus_uasg := public.current_user_campus_uasg();
    new.descricao := btrim(new.descricao);
    new.status := 'recebida';
    new.status_updated_at := null;
    new.resposta := null;
    new.created_at := now();
    new.updated_at := now();
    -- A captura só pode estar na pasta do próprio usuário.
    if new.captura_path is not null
       and split_part(new.captura_path, '/', 1) <> new.user_id::text then
      raise exception 'Captura de tela inválida.' using errcode = '22023';
    end if;
    return new;
  end if;

  -- UPDATE (só o superadmin chega aqui, pela RLS): o conteúdo do autor não muda.
  new.id := old.id;
  new.created_at := old.created_at;
  new.user_id := old.user_id;
  new.user_email := old.user_email;
  new.org_id := old.org_id;
  new.campus_uasg := old.campus_uasg;
  new.tipo := old.tipo;
  new.descricao := old.descricao;
  new.pagina_path := old.pagina_path;
  new.pagina_nome := old.pagina_nome;
  new.captura_path := old.captura_path;
  new.user_agent := old.user_agent;
  new.resposta := nullif(btrim(coalesce(new.resposta, '')), '');
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.status_updated_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.sugestoes_melhoria_before_write() from public, anon, authenticated;

drop trigger if exists sugestoes_melhoria_before_write on public.sugestoes_melhoria;
create trigger sugestoes_melhoria_before_write
  before insert or update on public.sugestoes_melhoria
  for each row execute function public.sugestoes_melhoria_before_write();

-- ---------------------------------------------------------------
-- 3. RLS: autor envia e lê as próprias; superadmin lê, trata e apaga todas
-- ---------------------------------------------------------------
alter table public.sugestoes_melhoria enable row level security;

revoke all on public.sugestoes_melhoria from anon, authenticated;
grant select, insert, update, delete on public.sugestoes_melhoria to authenticated;

drop policy if exists sugestoes_melhoria_insert_own on public.sugestoes_melhoria;
create policy sugestoes_melhoria_insert_own on public.sugestoes_melhoria
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists sugestoes_melhoria_select_own_or_superadmin on public.sugestoes_melhoria;
create policy sugestoes_melhoria_select_own_or_superadmin on public.sugestoes_melhoria
  for select to authenticated using (user_id = auth.uid() or public.is_superadmin_jwt());

drop policy if exists sugestoes_melhoria_update_superadmin on public.sugestoes_melhoria;
create policy sugestoes_melhoria_update_superadmin on public.sugestoes_melhoria
  for update to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());

drop policy if exists sugestoes_melhoria_delete_superadmin on public.sugestoes_melhoria;
create policy sugestoes_melhoria_delete_superadmin on public.sugestoes_melhoria
  for delete to authenticated using (public.is_superadmin_jwt());

-- ---------------------------------------------------------------
-- 4. Capturas de tela (bucket privado, 5 MB, pasta = id do usuário)
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sugestoes-capturas', 'sugestoes-capturas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists sugestoes_capturas_insert_own on storage.objects;
create policy sugestoes_capturas_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'sugestoes-capturas'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 1
  );

drop policy if exists sugestoes_capturas_select_own_or_superadmin on storage.objects;
create policy sugestoes_capturas_select_own_or_superadmin on storage.objects
  for select to authenticated
  using (
    bucket_id = 'sugestoes-capturas'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_superadmin_jwt())
  );

drop policy if exists sugestoes_capturas_delete_superadmin on storage.objects;
create policy sugestoes_capturas_delete_superadmin on storage.objects
  for delete to authenticated
  using (bucket_id = 'sugestoes-capturas' and public.is_superadmin_jwt());
