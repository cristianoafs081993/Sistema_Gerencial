-- As liquidações por empenho passaram a ser lidas direto de
-- contratos_api_faturas/contratos_api_fatura_empenhos (mantidas pelo
-- sync-contratos-comprasnet). A Edge Function refresh-comprasnet-liquidacoes-cache
-- foi aposentada; este cron deixa de chamá-la.
--
-- As tabelas contratos_api_empenho_liquidacoes_cache* ficam como estão por ora
-- (o painel de Energia ainda as usa como reserva quando não há faturas).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'refresh-comprasnet-liquidacoes-cache-hourly') then
    perform cron.unschedule('refresh-comprasnet-liquidacoes-cache-hourly');
  end if;
end
$$;
