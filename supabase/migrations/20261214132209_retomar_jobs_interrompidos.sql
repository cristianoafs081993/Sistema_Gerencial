-- Retoma jobs de extracao que o worker deixou em "processing" quando a Edge Function foi encerrada no meio
-- (limite de tempo ou memoria). Antes, o despachante so olhava "retryable" e esses jobs ficavam parados para sempre.
-- - processing com lease vencido ha mais de 5 min, dos ultimos 4 dias, com tentativas sobrando: chama o worker de novo
--   (claim_process_extraction_job ja aceita esse caso e conta a tentativa).
-- - processing com lease vencido e sem tentativas: marca como falha, com motivo em portugues.
create or replace function public.dispatch_due_process_extraction_jobs(p_limit integer default 3)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_secret text;
  v_job record;
  v_count integer := 0;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets
    where name = 'process_pdf_retry_secret' limit 1;
  if coalesce(v_secret, '') = '' then raise exception 'Missing process_pdf_retry_secret'; end if;

  -- Sem tentativas: encerra como falha, para o processo nao ficar "em processamento".
  with esgotados as (
    update public.process_extraction_jobs j
       set status = 'failed',
           lease_expires_at = null,
           finished_at = now(),
           last_error_code = 'worker_interrompido',
           last_error_message = 'A leitura foi interrompida no meio (tempo ou memoria do servidor) em todas as tentativas.',
           pdf_text = null,
           updated_at = now()
     where j.status = 'processing'
       and j.lease_expires_at < now() - interval '5 minutes'
       and j.updated_at > now() - interval '4 days'
       and j.attempt_count >= 3
    returning j.id, j.tenant_id, j.suap_id, j.current_run_id
  ), runs as (
    update public.process_extraction_runs r
       set status = 'failed', error_code = 'worker_interrompido',
           error_message = 'A leitura foi interrompida no meio em todas as tentativas.', finished_at = now()
      from esgotados e
     where r.id = e.current_run_id and r.status = 'processing'
    returning r.id
  )
  update public.processos p
     set status = 'extraction_failed', updated_at = now()
    from esgotados e
   where p.tenant_id = e.tenant_id and p.suap_id = e.suap_id
     and p.status in ('processing_extraction', 'processing_chunks', 'consolidating_extraction', 'queued_extraction');

  for v_job in
    update public.process_extraction_jobs j
       set next_retry_at = now() + interval '10 minutes', updated_at = now()
     where j.id in (
       select id from public.process_extraction_jobs
        where (status = 'retryable' and next_retry_at <= now())
           or (
             status = 'processing'
             and lease_expires_at < now() - interval '5 minutes'
             and updated_at > now() - interval '4 days'
             and attempt_count < 3
             and coalesce(next_retry_at, '-infinity'::timestamptz) <= now()
           )
        order by coalesce(next_retry_at, updated_at)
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
$function$;
