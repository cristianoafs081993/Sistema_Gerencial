-- Limpeza diária dos PDFs vencidos do módulo Bolsas: 00:20 em Brasília (03:20 UTC).
-- O prazo de guarda fica em public.bolsa_calcular_apagar_em. Segredo interno criado no Vault,
-- nunca embutido no código ou no texto do cron.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'bolsas_pdfs_cleanup_secret') THEN
    PERFORM vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'bolsas_pdfs_cleanup_secret',
      'Autenticação interna da limpeza diária dos PDFs das bolsas');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.validate_bolsas_pdfs_cleanup_secret(p_secret text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT length(coalesce(p_secret, '')) >= 64 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets WHERE name = 'bolsas_pdfs_cleanup_secret' AND decrypted_secret = p_secret);
$$;
REVOKE ALL ON FUNCTION public.validate_bolsas_pdfs_cleanup_secret(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_bolsas_pdfs_cleanup_secret(text) TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_bolsas_pdfs_cleanup() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  -- Só chama a função quando há PDF vencido, para não gastar invocações à toa.
  IF NOT EXISTS (
    SELECT 1 FROM public.bolsa_competencia_documentos
    WHERE apagado_em IS NULL AND storage_path IS NOT NULL AND apagar_em <= now()
  ) THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'bolsas_pdfs_cleanup_secret' LIMIT 1;
  IF coalesce(token, '') = '' THEN RAISE EXCEPTION 'Segredo da limpeza dos PDFs das bolsas não configurado'; END IF;
  SELECT net.http_post(url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/cleanup-bolsas-pdfs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cleanup-secret', token),
    body := '{}'::jsonb, timeout_milliseconds := 120000) INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_bolsas_pdfs_cleanup() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_bolsas_pdfs_cleanup() TO service_role;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'bolsas-pdfs-cleanup-daily';
SELECT cron.schedule('bolsas-pdfs-cleanup-daily', '20 3 * * *', 'select public.dispatch_bolsas_pdfs_cleanup();');
