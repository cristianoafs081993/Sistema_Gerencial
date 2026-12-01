-- Pregoes PNCP: troca o cron diario (19 UASGs numa chamada so) por um cron rotativo.
--
-- O job diario sync-licitacoes-pncp-daily nunca concluiu: a chamada unica com as 19 UASGs
-- estoura o limite de tempo da Edge Function e a execucao ficava presa em "running"
-- (a ultima atualizacao bem-sucedida dos pregoes era de agosto/2026).
-- Agora, a cada 30 minutos (minutos 15 e 45, defasado do cron das atas), a function
-- processa a UASG IFRN tentada ha mais tempo (modo "rotate"); as 19 UASGs sao
-- percorridas algumas vezes por dia.

-- 1. Encerra as execucoes que ficaram presas em "running".
update public.licitacoes_pncp_sync_runs
set status = 'error',
    finished_at = coalesce(finished_at, now()),
    error_message = coalesce(error_message, 'Execucao interrompida (limite de tempo da Edge Function).')
where status = 'running'
  and started_at < now() - interval '15 minutes';

-- 2. Troca o agendamento.
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('sync-licitacoes-pncp-daily')
where exists (
  select 1 from cron.job where jobname = 'sync-licitacoes-pncp-daily'
);

select cron.unschedule('sync-licitacoes-pncp-rotativo')
where exists (
  select 1 from cron.job where jobname = 'sync-licitacoes-pncp-rotativo'
);

select cron.schedule(
  'sync-licitacoes-pncp-rotativo',
  '15,45 * * * *',
  $$
  select net.http_post(
    url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-licitacoes-pncp',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"source": "supabase-cron-rotate", "mode": "rotate"}'::jsonb,
    timeout_milliseconds := 600000
  );
  $$
);
