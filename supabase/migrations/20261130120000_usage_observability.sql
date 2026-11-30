-- Observabilidade de uso do SIAGES (site e extensão).
--
-- O banco está no plano Free (500 MB): nada aqui grava uma linha por clique.
--   usage_sessions       uma linha por sessão de uso (tempo ativo medido pelo navegador)
--   usage_screen_daily   visitas e tempo ativo por usuário, tela e dia
--   usage_feature_daily  chamadas de funções/RPC, exportações e comandos da extensão por usuário e dia
--   usage_error_events   erros de tela e falhas de chamada (retidos por 90 dias, com limite por usuário)
-- A escrita é só pela RPC record_usage_batch (usuário autenticado); a leitura é só do superadmin.
-- O dia de uso é contado no fuso de Natal (America/Fortaleza, UTC-3).

-- ---------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------
-- user_id sem FK: o histórico do relatório sobrevive à exclusão do usuário.
create table if not exists public.usage_sessions (
  id uuid primary key,
  user_id uuid not null,
  user_email text,
  org_id uuid,
  campus_uasg text,
  device_type text,
  browser text,
  os text,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('logout', 'inactivity', 'closed')),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  heartbeat_count integer not null default 0 check (heartbeat_count >= 0)
);

create index if not exists usage_sessions_started_idx on public.usage_sessions (started_at desc);
create index if not exists usage_sessions_user_started_idx on public.usage_sessions (user_id, started_at desc);
create index if not exists usage_sessions_open_idx on public.usage_sessions (last_seen_at) where ended_at is null;

create table if not exists public.usage_screen_daily (
  usage_date date not null,
  user_id uuid not null,
  screen_id text not null,
  campus_uasg text,
  visits integer not null default 0 check (visits >= 0),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  last_seen_at timestamptz not null default now(),
  primary key (usage_date, user_id, screen_id)
);

create index if not exists usage_screen_daily_screen_idx on public.usage_screen_daily (screen_id, usage_date);

create table if not exists public.usage_feature_daily (
  usage_date date not null,
  user_id uuid not null,
  source text not null check (source in ('web', 'extension')),
  kind text not null check (kind in (
    'edge_function', 'rpc', 'export', 'page_load',
    'palette_open', 'palette_command', 'text_snippet', 'keyboard_command'
  )),
  name text not null,
  context text not null default '',
  campus_uasg text,
  uses integer not null default 0 check (uses >= 0),
  failures integer not null default 0 check (failures >= 0),
  total_duration_ms bigint not null default 0 check (total_duration_ms >= 0),
  max_duration_ms integer not null default 0 check (max_duration_ms >= 0),
  last_used_at timestamptz not null default now(),
  primary key (usage_date, user_id, source, kind, name, context)
);

create index if not exists usage_feature_daily_kind_idx on public.usage_feature_daily (source, kind, usage_date);

create table if not exists public.usage_error_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  user_id uuid not null,
  campus_uasg text,
  session_id uuid,
  source text not null check (source in ('web', 'extension')),
  kind text not null check (kind in ('js_error', 'unhandled_rejection', 'request_failure')),
  screen_id text,
  message text not null,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists usage_error_events_occurred_idx on public.usage_error_events (occurred_at desc);
create index if not exists usage_error_events_user_occurred_idx on public.usage_error_events (user_id, occurred_at desc);

comment on table public.usage_sessions is
  'Sessões de uso do site. O tempo ativo conta só com a aba visível e interação recente. Escrita por record_usage_batch.';
comment on table public.usage_screen_daily is
  'Visitas e segundos ativos por usuário, tela (appScreens.id) e dia (America/Fortaleza).';
comment on table public.usage_feature_daily is
  'Uso agregado por dia: funções, RPCs, exportações e carregamento inicial do site; aberturas da paleta, comandos, atalhos de texto e teclas da extensão.';
comment on table public.usage_error_events is
  'Erros de tela e falhas de chamada vistos pelo navegador. Retenção de 90 dias e limite de 60 por usuário por hora.';

-- ---------------------------------------------------------------
-- 2. RLS: leitura só do superadmin; sem escrita direta
-- ---------------------------------------------------------------
alter table public.usage_sessions enable row level security;
alter table public.usage_screen_daily enable row level security;
alter table public.usage_feature_daily enable row level security;
alter table public.usage_error_events enable row level security;

revoke all on public.usage_sessions, public.usage_screen_daily, public.usage_feature_daily, public.usage_error_events
  from anon, authenticated;
grant select on public.usage_sessions, public.usage_screen_daily, public.usage_feature_daily, public.usage_error_events
  to authenticated;

drop policy if exists usage_sessions_select_superadmin on public.usage_sessions;
create policy usage_sessions_select_superadmin on public.usage_sessions
  for select to authenticated using (public.is_superadmin_jwt());

drop policy if exists usage_screen_daily_select_superadmin on public.usage_screen_daily;
create policy usage_screen_daily_select_superadmin on public.usage_screen_daily
  for select to authenticated using (public.is_superadmin_jwt());

drop policy if exists usage_feature_daily_select_superadmin on public.usage_feature_daily;
create policy usage_feature_daily_select_superadmin on public.usage_feature_daily
  for select to authenticated using (public.is_superadmin_jwt());

drop policy if exists usage_error_events_select_superadmin on public.usage_error_events;
create policy usage_error_events_select_superadmin on public.usage_error_events
  for select to authenticated using (public.is_superadmin_jwt());

-- ---------------------------------------------------------------
-- 3. Gravação: um lote por chamada (o site envia a cada minuto)
-- ---------------------------------------------------------------
create or replace function public.usage_safe_timestamptz(p_value text)
returns timestamptz
language plpgsql
immutable
as $$
begin
  return p_value::timestamptz;
exception when others then
  return null;
end;
$$;

create or replace function public.usage_clamp_int(p_value text, p_min integer, p_max integer)
returns integer
language plpgsql
immutable
as $$
begin
  return least(greatest(coalesce(round(p_value::numeric)::integer, p_min), p_min), p_max);
exception when others then
  return p_min;
end;
$$;

create or replace function public.record_usage_batch(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := nullif(auth.jwt() ->> 'email', '');
  v_now timestamptz := now();
  v_today date := (now() at time zone 'America/Fortaleza')::date;
  v_campus text;
  v_org uuid;
  v_session uuid;
  v_end_reason text;
  v_client jsonb;
  v_screens jsonb;
  v_features jsonb;
  v_errors jsonb;
  v_delta integer := 0;
  v_item jsonb;
  v_used_at timestamptz;
  v_recent_errors integer;
  v_screens_saved integer := 0;
  v_features_saved integer := 0;
  v_errors_saved integer := 0;
begin
  if v_uid is null then
    raise exception 'Sessão expirada.' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Lote de uso inválido.' using errcode = '22023';
  end if;

  v_campus := public.current_user_campus_uasg();
  begin
    v_org := public.current_user_org_id();
  exception when others then
    v_org := null;
  end;

  v_screens := case when jsonb_typeof(p_payload -> 'screens') = 'array' then p_payload -> 'screens' else '[]'::jsonb end;
  v_features := case when jsonb_typeof(p_payload -> 'features') = 'array' then p_payload -> 'features' else '[]'::jsonb end;
  v_errors := case when jsonb_typeof(p_payload -> 'errors') = 'array' then p_payload -> 'errors' else '[]'::jsonb end;
  v_client := case when jsonb_typeof(p_payload -> 'client') = 'object' then p_payload -> 'client' else '{}'::jsonb end;
  v_end_reason := case when p_payload ->> 'end_reason' in ('logout', 'closed') then p_payload ->> 'end_reason' end;

  -- Sessão (só o site manda session_id).
  if coalesce(p_payload ->> 'session_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_session := (p_payload ->> 'session_id')::uuid;

    select coalesce(sum(public.usage_clamp_int(x ->> 'active_seconds', 0, 300)), 0)::integer
      into v_delta
      from (select x from jsonb_array_elements(v_screens) x limit 50) s;

    insert into public.usage_sessions as s (
      id, user_id, user_email, org_id, campus_uasg, device_type, browser, os,
      started_at, last_seen_at, ended_at, end_reason, active_seconds, heartbeat_count
    ) values (
      v_session, v_uid, v_email, v_org, v_campus,
      left(v_client ->> 'device_type', 20), left(v_client ->> 'browser', 40), left(v_client ->> 'os', 40),
      v_now, v_now,
      case when v_end_reason is not null then v_now end, v_end_reason,
      least(v_delta, 60), 1
    )
    on conflict (id) do update set
      last_seen_at = v_now,
      heartbeat_count = s.heartbeat_count + 1,
      -- O tempo ativo nunca passa do tempo de relógio da sessão (várias abas não somam em dobro).
      active_seconds = least(
        s.active_seconds + v_delta,
        greatest(extract(epoch from (v_now - s.started_at))::integer, 0) + 60
      ),
      campus_uasg = v_campus,
      ended_at = case when v_end_reason is not null then v_now end,
      end_reason = v_end_reason
    where s.user_id = v_uid;
  end if;

  -- Telas.
  for v_item in select x from jsonb_array_elements(v_screens) x limit 50 loop
    continue when coalesce(v_item ->> 'screen_id', '') !~ '^[a-z0-9][a-z0-9-]{0,79}$';
    continue when public.usage_clamp_int(v_item ->> 'visits', 0, 50) = 0
      and public.usage_clamp_int(v_item ->> 'active_seconds', 0, 300) = 0;

    insert into public.usage_screen_daily as d (usage_date, user_id, screen_id, campus_uasg, visits, active_seconds, last_seen_at)
    values (
      v_today, v_uid, v_item ->> 'screen_id', v_campus,
      public.usage_clamp_int(v_item ->> 'visits', 0, 50),
      public.usage_clamp_int(v_item ->> 'active_seconds', 0, 300),
      v_now
    )
    on conflict (usage_date, user_id, screen_id) do update set
      visits = d.visits + excluded.visits,
      active_seconds = d.active_seconds + excluded.active_seconds,
      campus_uasg = excluded.campus_uasg,
      last_seen_at = v_now;
    v_screens_saved := v_screens_saved + 1;
  end loop;

  -- Funções, exportações e comandos da extensão (a extensão pode enviar o que ficou na fila por até 7 dias).
  for v_item in select x from jsonb_array_elements(v_features) x limit 200 loop
    continue when coalesce(v_item ->> 'source', 'web') not in ('web', 'extension');
    continue when coalesce(v_item ->> 'kind', '') not in (
      'edge_function', 'rpc', 'export', 'page_load', 'palette_open', 'palette_command', 'text_snippet', 'keyboard_command'
    );
    continue when coalesce(v_item ->> 'name', '') !~ '^[A-Za-z0-9_./:#@ -]{1,80}$';
    continue when public.usage_clamp_int(v_item ->> 'uses', 0, 10000) = 0;

    v_used_at := public.usage_safe_timestamptz(v_item ->> 'last_used_at');
    if v_used_at is null or v_used_at > v_now or v_used_at < v_now - interval '7 days' then
      v_used_at := v_now;
    end if;

    insert into public.usage_feature_daily as f (
      usage_date, user_id, source, kind, name, context, campus_uasg,
      uses, failures, total_duration_ms, max_duration_ms, last_used_at
    ) values (
      (v_used_at at time zone 'America/Fortaleza')::date, v_uid,
      coalesce(v_item ->> 'source', 'web'), v_item ->> 'kind', v_item ->> 'name',
      left(regexp_replace(coalesce(v_item ->> 'context', ''), '[^A-Za-z0-9_.:-]', '', 'g'), 40),
      v_campus,
      public.usage_clamp_int(v_item ->> 'uses', 0, 10000),
      least(public.usage_clamp_int(v_item ->> 'failures', 0, 10000), public.usage_clamp_int(v_item ->> 'uses', 0, 10000)),
      public.usage_clamp_int(v_item ->> 'total_duration_ms', 0, 2000000000),
      public.usage_clamp_int(v_item ->> 'max_duration_ms', 0, 600000),
      v_used_at
    )
    on conflict (usage_date, user_id, source, kind, name, context) do update set
      uses = f.uses + excluded.uses,
      failures = f.failures + excluded.failures,
      total_duration_ms = f.total_duration_ms + excluded.total_duration_ms,
      max_duration_ms = greatest(f.max_duration_ms, excluded.max_duration_ms),
      campus_uasg = excluded.campus_uasg,
      last_used_at = greatest(f.last_used_at, excluded.last_used_at);
    v_features_saved := v_features_saved + 1;
  end loop;

  -- Erros, com teto por usuário para não encher o banco num laço de erro.
  if jsonb_array_length(v_errors) > 0 then
    select count(*) into v_recent_errors
      from public.usage_error_events
     where user_id = v_uid and occurred_at > v_now - interval '1 hour';

    for v_item in select x from jsonb_array_elements(v_errors) x limit 20 loop
      exit when v_recent_errors >= 60;
      continue when coalesce(v_item ->> 'kind', '') not in ('js_error', 'unhandled_rejection', 'request_failure');
      continue when coalesce(btrim(v_item ->> 'message'), '') = '';

      insert into public.usage_error_events (user_id, campus_uasg, session_id, source, kind, screen_id, message, detail)
      values (
        v_uid, v_campus, v_session,
        case when v_item ->> 'source' = 'extension' then 'extension' else 'web' end,
        v_item ->> 'kind',
        case when coalesce(v_item ->> 'screen_id', '') ~ '^[a-z0-9][a-z0-9-]{0,79}$' then v_item ->> 'screen_id' end,
        left(v_item ->> 'message', 500),
        case
          when jsonb_typeof(v_item -> 'detail') = 'object' and length((v_item -> 'detail')::text) <= 2000 then v_item -> 'detail'
          else '{}'::jsonb
        end
      );
      v_recent_errors := v_recent_errors + 1;
      v_errors_saved := v_errors_saved + 1;
    end loop;
  end if;

  return jsonb_build_object('screens', v_screens_saved, 'features', v_features_saved, 'errors', v_errors_saved);
end;
$$;

revoke all on function public.record_usage_batch(jsonb) from public, anon;
grant execute on function public.record_usage_batch(jsonb) to authenticated;
revoke all on function public.usage_safe_timestamptz(text) from public, anon;
revoke all on function public.usage_clamp_int(text, integer, integer) from public, anon;

-- ---------------------------------------------------------------
-- 4. Trilha de auditoria: IP da requisição no login/logout
-- ---------------------------------------------------------------
-- A coluna existia mas nunca era preenchida. O PostgREST expõe os cabeçalhos em request.headers.
create or replace function public.audit_log_fill_request_ip()
returns trigger
language plpgsql
as $$
declare
  v_headers jsonb;
begin
  if new.ip_address is null then
    begin
      v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
      v_headers := null;
    end;
    new.ip_address := nullif(btrim(split_part(
      coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip', ''),
      ',', 1
    )), '');
  end if;
  return new;
end;
$$;

drop trigger if exists audit_log_fill_request_ip on public.audit_log;
create trigger audit_log_fill_request_ip
  before insert on public.audit_log
  for each row execute function public.audit_log_fill_request_ip();

-- ---------------------------------------------------------------
-- 5. Relatório (superadmin)
-- ---------------------------------------------------------------
create or replace function public.get_usage_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_result jsonb;
begin
  if not public.is_superadmin_jwt() then
    raise exception 'Apenas o superadmin pode ver o relatório de uso.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 800 then
    raise exception 'Período máximo de 800 dias.' using errcode = '22023';
  end if;

  v_from := p_from::timestamp at time zone 'America/Fortaleza';
  v_to := (p_to + 1)::timestamp at time zone 'America/Fortaleza';

  with
  users_all as (
    select u.id as user_id, u.email, u.created_at,
           coalesce(p.campus_uasg, '158366') as campus_uasg
      from auth.users u
      left join public.user_campus_preferences p on p.user_id = u.id
     where u.deleted_at is null
  ),
  sessions as (
    select * from public.usage_sessions where started_at >= v_from and started_at < v_to
  ),
  screens as (
    select * from public.usage_screen_daily where usage_date between p_from and p_to
  ),
  features as (
    select * from public.usage_feature_daily where usage_date between p_from and p_to
  ),
  errors as (
    select * from public.usage_error_events where occurred_at >= v_from and occurred_at < v_to
  ),
  -- Atividade por usuário e dia (sessão, tela ou recurso conta como ativo).
  activity as (
    select user_id, (started_at at time zone 'America/Fortaleza')::date as day, campus_uasg from sessions
    union
    select user_id, usage_date, campus_uasg from screens
    union
    select user_id, usage_date, campus_uasg from features
  ),
  active_users as (
    select distinct on (a.user_id) a.user_id, coalesce(a.campus_uasg, u.campus_uasg, '158366') as campus_uasg
      from activity a
      left join users_all u on u.user_id = a.user_id
     order by a.user_id, a.day desc
  ),
  logins as (
    select user_id, count(*) as n
      from public.audit_log
     where event_type = 'login' and created_at >= v_from and created_at < v_to
     group by user_id
  ),
  savings as (
    select lower(e.user_email) as email, sum(e.saved_minutes) as saved_minutes, count(*) as runs
      from public.automation_savings_events e
     where e.occurred_at >= v_from and e.occurred_at < v_to
     group by lower(e.user_email)
  ),
  per_user as (
    select
      au.user_id,
      coalesce(u.email, (select max(s.user_email) from sessions s where s.user_id = au.user_id)) as email,
      au.campus_uasg,
      (select count(*) from sessions s where s.user_id = au.user_id) as sessions,
      (select coalesce(sum(s.active_seconds), 0) from sessions s where s.user_id = au.user_id) as active_seconds,
      (select count(distinct a.day) from activity a where a.user_id = au.user_id) as active_days,
      (select count(distinct date_trunc('week', a.day)) from activity a where a.user_id = au.user_id) as active_weeks,
      (select count(distinct sc.screen_id) from screens sc where sc.user_id = au.user_id) as screens_used,
      (select coalesce(sum(f.uses), 0) from features f where f.user_id = au.user_id and f.source = 'extension') as extension_uses,
      (select min(s.started_at) from public.usage_sessions s where s.user_id = au.user_id) as first_seen_at,
      (select max(a.day) from activity a where a.user_id = au.user_id) as last_active_day,
      (select min(f.last_used_at) from public.usage_feature_daily f
        where f.user_id = au.user_id and f.kind in ('edge_function', 'export', 'palette_command')) as first_feature_at,
      coalesce((select l.n from logins l where l.user_id = au.user_id), 0) as logins,
      coalesce((select sv.saved_minutes from savings sv where sv.email = lower(u.email)), 0) as saved_minutes
    from active_users au
    left join users_all u on u.user_id = au.user_id
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'generated_at', now(),
    'summary', jsonb_build_object(
      'registered_users', (select count(*) from users_all),
      'active_users', (select count(*) from active_users),
      'new_users', (select count(*) from users_all where created_at >= v_from and created_at < v_to),
      'returning_users', (select count(*) from per_user where active_weeks >= 2),
      'sessions', (select count(*) from sessions),
      'active_seconds', (select coalesce(sum(active_seconds), 0) from sessions),
      'avg_session_active_seconds', (select coalesce(round(avg(active_seconds)), 0) from sessions where active_seconds > 0),
      'logins', (select coalesce(sum(n), 0) from logins),
      'screen_visits', (select coalesce(sum(visits), 0) from screens),
      'feature_uses', (select coalesce(sum(uses), 0) from features where source = 'web'),
      'extension_uses', (select coalesce(sum(uses), 0) from features where source = 'extension'),
      'extension_users', (select count(distinct user_id) from features where source = 'extension'),
      'errors', (select count(*) from errors),
      'saved_minutes', (select coalesce(sum(saved_minutes), 0) from savings),
      'automation_runs', (select coalesce(sum(runs), 0) from savings)
    ),
    'by_campus', coalesce((
      select jsonb_agg(c order by c.active_users desc, c.registered_users desc) from (
        select
          k.campus_uasg,
          (select count(*) from users_all u where u.campus_uasg = k.campus_uasg) as registered_users,
          (select count(*) from active_users a where a.campus_uasg = k.campus_uasg) as active_users,
          (select count(*) from sessions s where s.campus_uasg = k.campus_uasg) as sessions,
          (select coalesce(sum(s.active_seconds), 0) from sessions s where s.campus_uasg = k.campus_uasg) as active_seconds,
          (select coalesce(sum(sc.visits), 0) from screens sc where sc.campus_uasg = k.campus_uasg) as screen_visits,
          (select coalesce(sum(f.uses), 0) from features f where f.campus_uasg = k.campus_uasg and f.source = 'extension') as extension_uses,
          (select count(*) from errors e where e.campus_uasg = k.campus_uasg) as errors,
          (select coalesce(sum(p.saved_minutes), 0) from per_user p where p.campus_uasg = k.campus_uasg) as saved_minutes
        from (select campus_uasg from users_all union select campus_uasg from active_users) k
        where k.campus_uasg is not null
      ) c
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(d order by d.day) from (
        select a.day,
               count(distinct a.user_id) as active_users,
               coalesce((select sum(s.active_seconds) from sessions s
                          where (s.started_at at time zone 'America/Fortaleza')::date = a.day), 0) as active_seconds
          from activity a
         group by a.day
      ) d
    ), '[]'::jsonb),
    'weekly_by_campus', coalesce((
      select jsonb_agg(w order by w.week_start, w.campus_uasg) from (
        select date_trunc('week', a.day)::date as week_start,
               coalesce(a.campus_uasg, '158366') as campus_uasg,
               count(distinct a.user_id) as active_users
          from activity a
         group by 1, 2
      ) w
    ), '[]'::jsonb),
    'by_screen', coalesce((
      select jsonb_agg(s order by s.active_seconds desc) from (
        select screen_id, count(distinct user_id) as users, sum(visits) as visits, sum(active_seconds) as active_seconds
          from screens group by screen_id
      ) s
    ), '[]'::jsonb),
    'by_feature', coalesce((
      select jsonb_agg(f order by f.uses desc) from (
        select source, kind, name,
               count(distinct user_id) as users,
               sum(uses) as uses,
               sum(failures) as failures,
               case when sum(uses) > 0 then round(sum(total_duration_ms)::numeric / sum(uses)) else 0 end as avg_duration_ms,
               max(max_duration_ms) as max_duration_ms
          from features
         group by source, kind, name
      ) f
    ), '[]'::jsonb),
    'extension_by_context', coalesce((
      select jsonb_agg(x order by x.uses desc) from (
        select context, kind, count(distinct user_id) as users, sum(uses) as uses
          from features where source = 'extension'
         group by context, kind
      ) x
    ), '[]'::jsonb),
    'errors_top', coalesce((
      select jsonb_agg(e order by e.occurrences desc) from (
        select kind, coalesce(screen_id, '') as screen_id, message,
               count(*) as occurrences, count(distinct user_id) as users, max(occurred_at) as last_at
          from errors
         group by kind, coalesce(screen_id, ''), message
         order by count(*) desc
         limit 50
      ) e
    ), '[]'::jsonb),
    'by_user', coalesce((
      select jsonb_agg(p order by p.active_seconds desc) from per_user p
    ), '[]'::jsonb),
    'devices', coalesce((
      select jsonb_agg(d order by d.sessions desc) from (
        select coalesce(device_type, 'desconhecido') as device_type, coalesce(browser, 'desconhecido') as browser,
               count(*) as sessions
          from sessions group by 1, 2
      ) d
    ), '[]'::jsonb),
    'hourly', coalesce((
      select jsonb_agg(h order by h.hour) from (
        select extract(hour from started_at at time zone 'America/Fortaleza')::integer as hour, count(*) as sessions
          from sessions group by 1
      ) h
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_usage_report(date, date) from public, anon;
grant execute on function public.get_usage_report(date, date) to authenticated;

-- ---------------------------------------------------------------
-- 6. Manutenção diária: fecha sessões inativas e aplica a retenção
-- ---------------------------------------------------------------
create or replace function public.maintain_usage_observability()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closed integer;
  v_errors integer;
  v_sessions integer;
begin
  update public.usage_sessions
     set ended_at = last_seen_at, end_reason = 'inactivity'
   where ended_at is null and last_seen_at < now() - interval '30 minutes';
  get diagnostics v_closed = row_count;

  delete from public.usage_error_events where occurred_at < now() - interval '90 days';
  get diagnostics v_errors = row_count;

  -- Sessões detalhadas por 2 anos; os agregados diários ficam para o relatório final.
  delete from public.usage_sessions where started_at < now() - interval '2 years';
  get diagnostics v_sessions = row_count;

  return jsonb_build_object('closed_sessions', v_closed, 'deleted_errors', v_errors, 'deleted_sessions', v_sessions);
end;
$$;

revoke all on function public.maintain_usage_observability() from public, anon, authenticated;
grant execute on function public.maintain_usage_observability() to service_role;

-- pg_cron usa UTC: 06:25 UTC = 03:25 em Natal.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'maintain-usage-observability-daily';
    perform cron.schedule('maintain-usage-observability-daily', '25 6 * * *', 'select public.maintain_usage_observability();');
  end if;
end;
$$;
