-- Escalona o cron de contratacoes_14133 por modalidade para respeitar o limite de burst do PNCP (sem HTTP 429)
do $$
declare
  v_jobid bigint;
  v_name text;
begin
  foreach v_name in array array[
    'sync-contratacoes-14133-periodico',
    'sync-contratacoes-14133-dispensas',
    'sync-contratacoes-14133-inexigibilidades',
    'sync-contratacoes-14133-outras'
  ]
  loop
    select jobid into v_jobid from cron.job where jobname = v_name;
    if v_jobid is not null then
      perform cron.unschedule(v_jobid);
    end if;
  end loop;

  -- Dispensas (8) + itens e resultados no Compras.gov.br a cada 4h (minuto 05)
  perform cron.schedule(
    'sync-contratacoes-14133-dispensas',
    '5 */4 * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-contratacoes-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "sync", "modalidades": [8], "sincronizarItens": true, "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );

  -- Inexigibilidades (9) a cada 4h (minuto 25)
  perform cron.schedule(
    'sync-contratacoes-14133-inexigibilidades',
    '25 */4 * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-contratacoes-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "sync", "modalidades": [9], "sincronizarItens": false, "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );

  -- Concorrencia (4), Credenciamento (12) e Pregao (6) a cada 4h (minuto 45)
  perform cron.schedule(
    'sync-contratacoes-14133-outras',
    '45 */4 * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-contratacoes-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "sync", "modalidades": [4, 12, 6], "sincronizarItens": false, "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );
end $$;
