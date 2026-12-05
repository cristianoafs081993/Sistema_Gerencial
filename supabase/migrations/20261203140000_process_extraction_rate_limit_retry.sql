-- Gemini quota (429) errors are transient. Jobs marked 'retryable' used to stay
-- in the queue forever because nothing triggered the worker again, until the
-- PDF retention deleted the input and failed them. This adds a retry schedule,
-- a pg_cron dispatcher and keeps scheduled jobs' PDFs out of the retention.

alter table public.process_extraction_jobs
  add column if not exists next_retry_at timestamptz,
  add column if not exists rate_limit_retries integer not null default 0;

create index if not exists process_extraction_jobs_retry_due_idx
  on public.process_extraction_jobs (next_retry_at)
  where status = 'retryable';

-- A manual re-enqueue starts a fresh retry budget.
create or replace function public.reset_process_extraction_job_retry()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'queued' and old.status is distinct from 'queued' then
    new.rate_limit_retries := 0;
    new.next_retry_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists process_extraction_jobs_reset_retry on public.process_extraction_jobs;
create trigger process_extraction_jobs_reset_retry
  before update of status on public.process_extraction_jobs
  for each row execute function public.reset_process_extraction_job_retry();

-- Jobs that were left as 'retryable' before this change get a schedule now.
update public.process_extraction_jobs
   set next_retry_at = now()
 where status = 'retryable' and next_retry_at is null;

-- Shared secret between the dispatcher and the worker, kept only in Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'process_pdf_retry_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'process_pdf_retry_secret',
      'x-retry-secret do pg_cron process-pdf-retry-dispatch para o process-pdf-worker');
  end if;
end $$;

create or replace function public.verify_process_pdf_retry_secret(p_secret text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_secret, '') <> '' and exists (
    select 1 from vault.decrypted_secrets
     where name = 'process_pdf_retry_secret' and decrypted_secret = p_secret);
$$;
revoke all on function public.verify_process_pdf_retry_secret(text) from public, anon, authenticated;
grant execute on function public.verify_process_pdf_retry_secret(text) to service_role;

-- Calls the worker for due retries, authenticated by the Vault secret above
-- in the x-retry-secret header.
create or replace function public.dispatch_due_process_extraction_jobs(p_limit integer default 3)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_job record;
  v_count integer := 0;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets
    where name = 'process_pdf_retry_secret' limit 1;
  if coalesce(v_secret, '') = '' then raise exception 'Missing process_pdf_retry_secret'; end if;

  for v_job in
    update public.process_extraction_jobs j
       set next_retry_at = now() + interval '10 minutes', updated_at = now()
     where j.id in (
       select id from public.process_extraction_jobs
        where status = 'retryable' and next_retry_at <= now()
        order by next_retry_at
        limit least(greatest(coalesce(p_limit, 3), 1), 20)
        for update skip locked
     )
    returning j.id
  loop
    perform net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/process-pdf-worker',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-retry-secret', v_secret),
      body := jsonb_build_object('job_id', v_job.id),
      timeout_milliseconds := 150000
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.dispatch_due_process_extraction_jobs(integer) from public, anon, authenticated;
grant execute on function public.dispatch_due_process_extraction_jobs(integer) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'process-pdf-retry-dispatch';
select cron.schedule('process-pdf-retry-dispatch', '*/5 * * * *',
  $$select public.dispatch_due_process_extraction_jobs(3);$$);

-- Retention: a job waiting for a scheduled retry still needs its PDF.
create or replace function public.suap_expired_pdf_candidates(p_limit integer default 50, p_name text default null)
returns table(object_name text, object_updated_at timestamptz, object_size bigint)
language sql security definer set search_path = public, storage as $$
  select o.name, greatest(o.created_at, coalesce(o.updated_at, o.created_at)),
         coalesce((o.metadata->>'size')::bigint, 0)
  from storage.objects o
  where o.bucket_id = 'suap-pdfs'
    and (p_name is null or o.name = p_name)
    and lower(o.name) like '%.pdf'
    and greatest(o.created_at, coalesce(o.updated_at, o.created_at)) < now() - interval '3 days'
    and not exists (
      select 1 from public.processos p
      where (p.pdf_url = o.name or (p.tenant_id::text = split_part(o.name, '/', 1)
              and p.suap_id = regexp_replace(split_part(o.name, '/', 2), '[.]pdf$', '', 'i')) or exists (
        select 1 from public.suap_processo_documentos d
        where d.processo_id = p.id and d.tenant_id = p.tenant_id
          and d.storage_path = o.name
      ))
        and (exists (
          select 1 from public.process_extraction_jobs j
          where j.tenant_id = p.tenant_id and j.suap_id = p.suap_id
            and j.status in ('queued', 'processing', 'retryable')
            and (j.lease_expires_at > now() or j.updated_at > now() - interval '30 minutes'
                 or (j.status = 'retryable' and j.next_retry_at is not null))
        ) or exists (
          select 1 from public.suap_processo_documentos d
          where d.processo_id = p.id and d.tenant_id = p.tenant_id and d.download_status = 'downloading'
            and d.updated_at > now() - interval '30 minutes'
        ) or (p.status in ('pending_extraction', 'pdf_uploaded', 'queued_extraction', 'processing_extraction', 'processing_chunks', 'consolidating_extraction')
              and p.updated_at > now() - interval '30 minutes'))
    )
  order by greatest(o.created_at, coalesce(o.updated_at, o.created_at)), o.name
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create or replace function public.suap_clear_deleted_pdf_reference(p_name text)
returns void language plpgsql security definer set search_path = public, storage as $$
begin
  -- A newly uploaded object at the same path must retain its reference.
  if exists (select 1 from storage.objects where bucket_id = 'suap-pdfs' and name = p_name) then
    return;
  end if;
  -- Fail interrupted jobs so they do not resume using a removed input.
  update public.process_extraction_runs r
    set status = 'failed', error_code = 'pdf_expired',
        error_message = 'PDF removido após o prazo de retenção; baixe-o novamente.', finished_at = now()
    from public.process_extraction_jobs j, public.processos p
    where r.id = j.current_run_id and j.tenant_id = p.tenant_id and j.suap_id = p.suap_id
      and (p.pdf_url = p_name or exists (select 1 from public.suap_processo_documentos d where d.processo_id = p.id and d.storage_path = p_name))
      and j.status in ('queued', 'processing', 'retryable') and coalesce(j.lease_expires_at, '-infinity') <= now()
      and j.updated_at <= now() - interval '30 minutes' and r.status in ('queued', 'processing');
  update public.process_extraction_jobs j
    set status = 'failed', lease_expires_at = null, finished_at = now(), updated_at = now(), next_retry_at = null,
        last_error_code = 'pdf_expired', last_error_message = 'PDF removido após o prazo de retenção; baixe-o novamente.'
    from public.processos p
    where j.tenant_id = p.tenant_id and j.suap_id = p.suap_id
      and (p.pdf_url = p_name or exists (select 1 from public.suap_processo_documentos d where d.processo_id = p.id and d.storage_path = p_name))
      and j.status in ('queued', 'processing', 'retryable') and coalesce(j.lease_expires_at, '-infinity') <= now()
      and j.updated_at <= now() - interval '30 minutes';
  -- Keep the error shown on the SUAP screen in sync with the failed job.
  update public.processos p set pdf_url = case when p.pdf_url = p_name then null else p.pdf_url end,
    status = case when p.status in ('pending_extraction', 'pdf_uploaded', 'queued_extraction', 'processing_extraction', 'processing_chunks', 'consolidating_extraction')
                       then 'extraction_failed' else p.status end,
    dados_completos = case
      when p.status in ('pending_extraction', 'pdf_uploaded', 'queued_extraction', 'processing_extraction', 'processing_chunks', 'consolidating_extraction')
           and jsonb_typeof(p.dados_completos) = 'object'
        then jsonb_set(p.dados_completos, '{extraction_job}',
               coalesce(p.dados_completos->'extraction_job', '{}'::jsonb) || jsonb_build_object(
                 'last_error_code', 'pdf_expired',
                 'last_error_message', 'PDF removido após o prazo de retenção; baixe-o novamente.',
                 'next_retry_at', null,
                 'updated_at', now()))
      else p.dados_completos end
    where p.pdf_url = p_name or exists (select 1 from public.suap_processo_documentos d where d.processo_id = p.id and d.storage_path = p_name);
  update public.suap_processo_documentos
    set storage_path = null, download_status = 'pending', byte_size = null,
        page_count = null, downloaded_at = null, download_error = null
    where storage_path = p_name and download_status = 'downloaded';
end;
$$;

-- Processes whose PDF was already removed still showed the old quota error.
update public.processos p
   set dados_completos = jsonb_set(p.dados_completos, '{extraction_job}',
         (p.dados_completos->'extraction_job') || jsonb_build_object(
           'last_error_code', 'pdf_expired',
           'last_error_message', 'PDF removido após o prazo de retenção; baixe-o novamente.',
           'updated_at', now()))
 where p.status = 'extraction_failed'
   and jsonb_typeof(p.dados_completos->'extraction_job') = 'object'
   and p.dados_completos->'extraction_job'->>'last_error_code' = 'provider_rate_limit'
   and exists (
     select 1 from public.process_extraction_jobs j
      where j.tenant_id = p.tenant_id and j.suap_id = p.suap_id
        and j.status = 'failed' and j.last_error_code = 'pdf_expired'
   );
