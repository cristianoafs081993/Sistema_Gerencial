-- O sync da UASG 158369 (Natal - Central) estoura o limite de CPU (2 s) da
-- Edge Function todo dia e nunca termina. Ele passa a rodar em 3 partes
-- (api_contrato_id % 3), cada uma em uma chamada separada, nos horarios livres
-- da janela da madrugada (07:00, 07:35 e 07:40 UTC = 04:00, 04:35 e 04:40 em Brasilia).
SELECT cron.unschedule(jobid) FROM cron.job
WHERE jobname = 'sync-contratos-comprasnet-uasg-158369'
   OR jobname LIKE 'sync-contratos-comprasnet-uasg-158369-parte-%';

DO $$
DECLARE
  horarios text[] := ARRAY['0 7 * * *', '35 7 * * *', '40 7 * * *'];
  parte int;
BEGIN
  FOR parte IN 0..2 LOOP
    PERFORM cron.schedule(
      'sync-contratos-comprasnet-uasg-158369-parte-' || (parte + 1)::text,
      horarios[parte + 1],
      format(
        $job$SELECT net.http_post(
          url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-contratos-comprasnet',
          headers := '{"Content-Type": "application/json"}'::jsonb,
          body := '{"source": "supabase-cron-daily", "unidadeCodigo": "158369", "parte": %s, "partes": 3}'::jsonb,
          timeout_milliseconds := 300000
        );$job$,
        parte
      )
    );
  END LOOP;
END $$;
