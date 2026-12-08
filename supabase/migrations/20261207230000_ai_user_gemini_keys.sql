-- Chave própria do Gemini por usuário.
-- Usuários de Currais Novos (e exceções configuradas) seguem com a chave institucional
-- das Edge Functions; os demais precisam cadastrar a própria chave quando
-- ai_key_policy.enforce_user_keys estiver ligado. A chave fica criptografada no
-- Supabase Vault e nunca volta para o navegador depois de salva.

create table if not exists public.ai_key_policy (
  id boolean primary key default true check (id),
  enforce_user_keys boolean not null default false,
  shared_campus_uasgs text[] not null default array['158366']::text[],
  shared_org_slugs text[] not null default array['ifrn-cn']::text[],
  shared_user_ids uuid[] not null default array[]::uuid[],
  updated_at timestamptz not null default now(),
  updated_by uuid
);

comment on table public.ai_key_policy is
  'Política única da IA: quem usa a chave institucional do Gemini e se a chave própria é obrigatória para os demais.';
comment on column public.ai_key_policy.enforce_user_keys is
  'Quando true, usuários fora dos campi/orgs/usuários compartilhados só usam IA com a própria chave.';
comment on column public.ai_key_policy.shared_org_slugs is
  'Orgs que usam a chave institucional, valendo só para contas sem campus do SUAP no perfil (contas antigas por e-mail).';

insert into public.ai_key_policy (id) values (true) on conflict (id) do nothing;

alter table public.ai_key_policy enable row level security;

drop policy if exists ai_key_policy_select_superadmin on public.ai_key_policy;
create policy ai_key_policy_select_superadmin on public.ai_key_policy
  for select to authenticated using ((select public.is_superadmin_jwt()));

drop policy if exists ai_key_policy_update_superadmin on public.ai_key_policy;
create policy ai_key_policy_update_superadmin on public.ai_key_policy
  for update to authenticated
  using ((select public.is_superadmin_jwt()))
  with check ((select public.is_superadmin_jwt()));

create table if not exists public.ai_user_api_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'gemini' check (provider = 'gemini'),
  vault_secret_id uuid not null,
  key_hint text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.ai_user_api_keys is
  'Referência à chave de API do Gemini de cada usuário. O valor fica no Supabase Vault; aqui só o id do segredo e os 4 últimos caracteres.';

alter table public.ai_user_api_keys enable row level security;

-- Sem políticas de escrita: gravação só pelas funções abaixo.
drop policy if exists ai_user_api_keys_select_own on public.ai_user_api_keys;
create policy ai_user_api_keys_select_own on public.ai_user_api_keys
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_superadmin_jwt()));

revoke all on public.ai_user_api_keys from anon;
revoke insert, update, delete on public.ai_user_api_keys from authenticated;
revoke all on public.ai_key_policy from anon;
revoke insert, delete on public.ai_key_policy from authenticated;

-- Ao apagar a linha (inclusive por exclusão do usuário), apaga o segredo do Vault.
create or replace function public.ai_user_api_keys_delete_secret()
returns trigger
language plpgsql
security definer
set search_path = public, vault
as $$
begin
  delete from vault.secrets where id = old.vault_secret_id;
  return old;
end;
$$;

revoke all on function public.ai_user_api_keys_delete_secret() from public, anon, authenticated;

drop trigger if exists ai_user_api_keys_delete_secret on public.ai_user_api_keys;
create trigger ai_user_api_keys_delete_secret
  after delete on public.ai_user_api_keys
  for each row execute function public.ai_user_api_keys_delete_secret();

-- Usa a chave institucional? Campus do SUAP decide; sem campus no perfil, decide a org.
create or replace function public.ai_usa_chave_institucional(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with policy as (
    select * from public.ai_key_policy where id
  ),
  perfil as (
    select coalesce(
      nullif(p.suap_campus_uasg, ''),
      (select m.campus_uasg from public.suap_campus_map m where m.sigla = upper(p.suap_campus_sigla) limit 1)
    ) as campus_uasg
    from public.user_profiles p
    where p.user_id = p_user_id
  )
  select p_user_id is not null and (
    exists (select 1 from policy where p_user_id = any(policy.shared_user_ids))
    or exists (
      select 1 from perfil, policy
      where perfil.campus_uasg is not null and perfil.campus_uasg = any(policy.shared_campus_uasgs)
    )
    or (
      not exists (select 1 from perfil where perfil.campus_uasg is not null)
      and exists (
        select 1
        from public.org_users ou
        join public.orgs o on o.id = ou.org_id
        cross join policy
        where ou.user_id = p_user_id and o.slug = any(policy.shared_org_slugs)
      )
    )
  );
$$;

revoke all on function public.ai_usa_chave_institucional(uuid) from public, anon, authenticated;

-- Situação da chave do usuário logado (sem o valor da chave).
create or replace function public.ai_minha_chave_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key public.ai_user_api_keys%rowtype;
  v_enforce boolean;
  v_shared boolean;
begin
  if v_uid is null then
    raise exception 'Sessão obrigatória.' using errcode = '42501';
  end if;

  select * into v_key from public.ai_user_api_keys where user_id = v_uid;
  select enforce_user_keys into v_enforce from public.ai_key_policy where id;
  v_shared := public.ai_usa_chave_institucional(v_uid);

  return jsonb_build_object(
    'has_key', v_key.user_id is not null,
    'key_hint', v_key.key_hint,
    'updated_at', v_key.updated_at,
    'uses_shared_key', coalesce(v_shared, false),
    'enforced', coalesce(v_enforce, false),
    'required', coalesce(v_enforce, false) and not coalesce(v_shared, false) and v_key.user_id is null
  );
end;
$$;

revoke all on function public.ai_minha_chave_status() from public, anon;
grant execute on function public.ai_minha_chave_status() to authenticated;

-- Salva ou troca a chave do usuário logado.
create or replace function public.ai_salvar_minha_chave(p_api_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, vault
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := btrim(coalesce(p_api_key, ''));
  v_secret_id uuid;
  v_hint text;
begin
  if v_uid is null then
    raise exception 'Sessão obrigatória.' using errcode = '42501';
  end if;
  if length(v_key) < 20 or length(v_key) > 200 or v_key !~ '^[A-Za-z0-9_.\-]+$' then
    raise exception 'Chave do Gemini em formato inválido.' using errcode = '22023';
  end if;

  v_hint := right(v_key, 4);

  select vault_secret_id into v_secret_id from public.ai_user_api_keys where user_id = v_uid;

  if v_secret_id is not null and exists (select 1 from vault.secrets where id = v_secret_id) then
    perform vault.update_secret(v_secret_id, v_key);
  else
    v_secret_id := vault.create_secret(
      v_key,
      'siages_gemini_user_' || v_uid::text || '_' || extract(epoch from clock_timestamp())::bigint::text,
      'Chave do Gemini do usuário ' || v_uid::text
    );
  end if;

  insert into public.ai_user_api_keys (user_id, provider, vault_secret_id, key_hint, created_at, updated_at)
  values (v_uid, 'gemini', v_secret_id, v_hint, now(), now())
  on conflict (user_id) do update
    set vault_secret_id = excluded.vault_secret_id,
        key_hint = excluded.key_hint,
        updated_at = now();

  return public.ai_minha_chave_status();
end;
$$;

revoke all on function public.ai_salvar_minha_chave(text) from public, anon;
grant execute on function public.ai_salvar_minha_chave(text) to authenticated;

-- Apaga a chave do usuário logado (o gatilho apaga o segredo do Vault).
create or replace function public.ai_apagar_minha_chave()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sessão obrigatória.' using errcode = '42501';
  end if;
  delete from public.ai_user_api_keys where user_id = v_uid;
  return public.ai_minha_chave_status();
end;
$$;

revoke all on function public.ai_apagar_minha_chave() from public, anon;
grant execute on function public.ai_apagar_minha_chave() to authenticated;

-- Só para as Edge Functions (service_role): qual chave usar para este usuário.
-- mode: 'user' (chave própria, em api_key), 'shared' (chave institucional do ambiente) ou 'missing'.
create or replace function public.ai_resolver_chave_gemini(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, vault
as $$
declare
  v_secret text;
  v_enforce boolean;
begin
  select enforce_user_keys into v_enforce from public.ai_key_policy where id;

  if p_user_id is not null then
    select s.decrypted_secret into v_secret
    from public.ai_user_api_keys k
    join vault.decrypted_secrets s on s.id = k.vault_secret_id
    where k.user_id = p_user_id;

    if v_secret is not null and length(v_secret) > 0 then
      return jsonb_build_object('mode', 'user', 'api_key', v_secret);
    end if;
  end if;

  if not coalesce(v_enforce, false) or public.ai_usa_chave_institucional(p_user_id) then
    return jsonb_build_object('mode', 'shared');
  end if;

  return jsonb_build_object('mode', 'missing', 'enforced', true);
end;
$$;

revoke all on function public.ai_resolver_chave_gemini(uuid) from public, anon, authenticated;
grant execute on function public.ai_resolver_chave_gemini(uuid) to service_role;
