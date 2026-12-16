-- Fila de leitura de PDF (Gemini): pedido que está há mais de 2 dias na fila sai dela.
-- A idade conta a partir do último acionamento (criação da execução atual), não da
-- primeira vez que o processo foi lido. Se o usuário acionar a leitura de novo,
-- enqueue_process_extraction_job reabre o mesmo job normalmente.

create or replace function public.expire_stale_process_extraction_jobs(p_max_age interval default interval '2 days')
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_count integer := 0;
begin
  with vencidos as (
    update public.process_extraction_jobs j
       set status = 'failed',
           lease_expires_at = null,
           next_retry_at = null,
           finished_at = now(),
           last_error_code = 'fila_expirada',
           last_error_message = 'O pedido ficou mais de 2 dias na fila sem ser lido e foi retirado. Acione a leitura de novo se precisar.',
           pdf_text = null,
           updated_at = now()
     where j.status in ('queued', 'retryable', 'processing')
       and coalesce(
             (select r.created_at from public.process_extraction_runs r where r.id = j.current_run_id),
             j.created_at
           ) < now() - coalesce(p_max_age, interval '2 days')
       and (j.lease_expires_at is null or j.lease_expires_at < now())
    returning j.id, j.tenant_id, j.suap_id, j.current_run_id
  ), chunks as (
    update public.process_extraction_job_chunks c
       set status = 'failed', last_error_code = 'fila_expirada'
      from vencidos v
     where c.job_id = v.id and c.status in ('queued', 'processing')
    returning c.id
  ), runs as (
    update public.process_extraction_runs r
       set status = 'failed', error_code = 'fila_expirada',
           error_message = 'O pedido ficou mais de 2 dias na fila e foi retirado.', finished_at = now()
      from vencidos v
     where r.id = v.current_run_id and r.status not in ('completed', 'failed')
    returning r.id
  ), processos as (
    update public.processos p
       set status = 'extraction_failed', updated_at = now()
      from vencidos v
     where p.tenant_id = v.tenant_id and p.suap_id = v.suap_id
       and p.status in ('pending_extraction', 'pdf_uploaded', 'queued_extraction', 'processing_extraction', 'processing_chunks', 'consolidating_extraction')
    returning p.suap_id
  )
  select count(*) into v_count from vencidos;
  return v_count;
end;
$$;

revoke all on function public.expire_stale_process_extraction_jobs(interval) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'process-pdf-expire-stale-queue') then
    perform cron.unschedule('process-pdf-expire-stale-queue');
  end if;
end $$;

select cron.schedule('process-pdf-expire-stale-queue', '7 * * * *',
  $cron$select public.expire_stale_process_extraction_jobs(interval '2 days');$cron$);
