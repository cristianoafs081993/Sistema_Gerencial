-- Participações dos campi do IFRN em IRPs de qualquer órgão.
--
-- A API do Compras.gov.br não lista as participações de uma UASG: é preciso
-- perguntar IRP por IRP. A rotina percorre as IRPs do país de madrugada, em
-- lotes: as não finalizadas todo dia e as finalizadas uma última vez. Só as
-- participações do IFRN são gravadas.

-- 1. Fila da varredura (uma linha curta por IRP) ------------------------------
CREATE TABLE IF NOT EXISTS public.irp_varredura (
  uasg_gerenciadora text NOT NULL,
  ano_irp integer NOT NULL,
  sequencial_irp integer NOT NULL,
  situacao text,                         -- situação no catálogo
  situacao_verificada text,              -- situação quando as manifestações foram lidas
  vista_em date NOT NULL,                -- último dia em que apareceu no catálogo
  verificada_em timestamptz,
  tentativas integer NOT NULL DEFAULT 0,
  proxima_tentativa_em timestamptz NOT NULL DEFAULT now(),
  erro text,
  PRIMARY KEY (uasg_gerenciadora, ano_irp, sequencial_irp)
);

-- 2. Participações do IFRN -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.irp_participacoes_ifrn (
  uasg_participante text NOT NULL,
  uasg_gerenciadora text NOT NULL,
  ano_irp integer NOT NULL,
  sequencial_irp integer NOT NULL,
  numero_irp text,
  nome_uasg_gerenciadora text,
  contratacao text,
  tipo_contratacao text,
  titulo text,
  valor_estimado numeric,
  data_abertura date,
  data_conclusao_estimada date,
  data_fim_validade_ata date,
  situacao text,
  total_manifestacoes integer NOT NULL DEFAULT 0,
  itens_manifestados integer NOT NULL DEFAULT 0,
  aceitas integer NOT NULL DEFAULT 0,
  em_analise integer NOT NULL DEFAULT 0,
  recusadas integer NOT NULL DEFAULT 0,
  quantidade_total numeric NOT NULL DEFAULT 0,
  ultima_avaliacao text,
  ultimo_registro text,
  verificada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (uasg_participante, uasg_gerenciadora, ano_irp, sequencial_irp),
  FOREIGN KEY (uasg_gerenciadora, ano_irp, sequencial_irp)
    REFERENCES public.irp_varredura (uasg_gerenciadora, ano_irp, sequencial_irp) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_irp_participacoes_ifrn_irp
  ON public.irp_participacoes_ifrn (uasg_gerenciadora, ano_irp, sequencial_irp);

-- Dados públicos do Compras.gov.br: leitura para quem está logado, escrita só da rotina.
ALTER TABLE public.irp_varredura ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.irp_participacoes_ifrn ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.irp_varredura, public.irp_participacoes_ifrn FROM anon, authenticated;
GRANT SELECT ON public.irp_varredura, public.irp_participacoes_ifrn TO authenticated;
GRANT ALL ON public.irp_varredura, public.irp_participacoes_ifrn TO service_role;

DROP POLICY IF EXISTS irp_varredura_leitura ON public.irp_varredura;
CREATE POLICY irp_varredura_leitura ON public.irp_varredura FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS irp_participacoes_ifrn_leitura ON public.irp_participacoes_ifrn;
CREATE POLICY irp_participacoes_ifrn_leitura ON public.irp_participacoes_ifrn FOR SELECT TO authenticated USING (true);

-- 3. Funções da rotina ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.irp_varredura_hoje() RETURNS date
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT (now() AT TIME ZONE 'America/Fortaleza')::date
$$;

-- IRPs que ainda precisam ser lidas hoje.
CREATE OR REPLACE FUNCTION public.irp_varredura_fila() RETURNS SETOF public.irp_varredura
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT v.* FROM public.irp_varredura v
  WHERE v.vista_em >= public.irp_varredura_hoje() - 3
    AND v.proxima_tentativa_em <= now()
    AND (
      v.verificada_em IS NULL
      OR v.situacao IS DISTINCT FROM v.situacao_verificada
      OR (coalesce(v.situacao, '') NOT ILIKE 'finalizada%'
          AND (v.verificada_em AT TIME ZONE 'America/Fortaleza')::date < public.irp_varredura_hoje())
    )
$$;

CREATE OR REPLACE FUNCTION public.irp_varredura_catalogar(p_irps jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_total integer;
BEGIN
  INSERT INTO public.irp_varredura AS v (uasg_gerenciadora, ano_irp, sequencial_irp, situacao, vista_em)
  SELECT DISTINCT ON (i.uasg, i.ano, i.seq) i.uasg, i.ano, i.seq, i.situacao, public.irp_varredura_hoje()
  FROM jsonb_to_recordset(p_irps) AS i(uasg text, ano integer, seq integer, situacao text)
  WHERE i.uasg IS NOT NULL AND i.ano IS NOT NULL AND i.seq IS NOT NULL
  ON CONFLICT (uasg_gerenciadora, ano_irp, sequencial_irp) DO UPDATE
    SET situacao = EXCLUDED.situacao, vista_em = EXCLUDED.vista_em;
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END $$;

-- Separa um lote e o segura por 10 minutos, para duas execuções não lerem a mesma IRP.
CREATE OR REPLACE FUNCTION public.irp_varredura_reservar(p_limite integer) RETURNS SETOF public.irp_varredura
LANGUAGE sql SET search_path = '' AS $$
  UPDATE public.irp_varredura v
     SET proxima_tentativa_em = now() + interval '10 minutes'
    FROM (
      SELECT f.uasg_gerenciadora, f.ano_irp, f.sequencial_irp
      FROM public.irp_varredura_fila() f
      ORDER BY (coalesce(f.situacao, '') ILIKE 'finalizada%'), f.tentativas, f.ano_irp DESC, f.verificada_em NULLS FIRST
      LIMIT greatest(1, least(p_limite, 200))
    ) l
   WHERE v.uasg_gerenciadora = l.uasg_gerenciadora AND v.ano_irp = l.ano_irp
     AND v.sequencial_irp = l.sequencial_irp AND v.proxima_tentativa_em <= now()
  RETURNING v.*
$$;

-- Troca as participações da IRP pelas que acabaram de ser lidas.
CREATE OR REPLACE FUNCTION public.irp_varredura_concluir(
  p_uasg text, p_ano integer, p_seq integer, p_situacao text, p_participacoes jsonb
) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.irp_participacoes_ifrn
   WHERE uasg_gerenciadora = p_uasg AND ano_irp = p_ano AND sequencial_irp = p_seq;

  INSERT INTO public.irp_participacoes_ifrn (
    uasg_participante, uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp, nome_uasg_gerenciadora,
    contratacao, tipo_contratacao, titulo, valor_estimado, data_abertura, data_conclusao_estimada,
    data_fim_validade_ata, situacao, total_manifestacoes, itens_manifestados, aceitas, em_analise,
    recusadas, quantidade_total, ultima_avaliacao, ultimo_registro)
  SELECT r.uasg_participante, p_uasg, p_ano, p_seq, r.numero_irp, r.nome_uasg_gerenciadora,
    r.contratacao, r.tipo_contratacao, r.titulo, r.valor_estimado, r.data_abertura, r.data_conclusao_estimada,
    r.data_fim_validade_ata, coalesce(r.situacao, p_situacao), r.total_manifestacoes, r.itens_manifestados, r.aceitas,
    r.em_analise, r.recusadas, r.quantidade_total, r.ultima_avaliacao, r.ultimo_registro
  FROM jsonb_populate_recordset(NULL::public.irp_participacoes_ifrn, coalesce(p_participacoes, '[]'::jsonb)) r;

  UPDATE public.irp_varredura
     SET verificada_em = now(), situacao_verificada = p_situacao, tentativas = 0,
         proxima_tentativa_em = now(), erro = NULL
   WHERE uasg_gerenciadora = p_uasg AND ano_irp = p_ano AND sequencial_irp = p_seq;
END $$;

CREATE OR REPLACE FUNCTION public.irp_varredura_falhar(p_uasg text, p_ano integer, p_seq integer, p_erro text) RETURNS void
LANGUAGE sql SET search_path = '' AS $$
  UPDATE public.irp_varredura
     SET tentativas = tentativas + 1, erro = left(p_erro, 300),
         proxima_tentativa_em = now() + interval '10 minutes' * least(tentativas + 1, 72)
   WHERE uasg_gerenciadora = p_uasg AND ano_irp = p_ano AND sequencial_irp = p_seq
$$;

REVOKE ALL ON FUNCTION public.irp_varredura_hoje(), public.irp_varredura_fila(),
  public.irp_varredura_catalogar(jsonb), public.irp_varredura_reservar(integer),
  public.irp_varredura_concluir(text, integer, integer, text, jsonb),
  public.irp_varredura_falhar(text, integer, integer, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.irp_varredura_hoje(), public.irp_varredura_fila(),
  public.irp_varredura_catalogar(jsonb), public.irp_varredura_reservar(integer),
  public.irp_varredura_concluir(text, integer, integer, text, jsonb),
  public.irp_varredura_falhar(text, integer, integer, text) TO service_role;

-- 4. Agendamento ---------------------------------------------------------------
DO $$BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'irp_participacoes_secret') THEN
    PERFORM vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'irp_participacoes_secret',
      'Autenticação interna da varredura de participações em IRPs');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.validate_irp_participacoes_secret(p_secret text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT length(coalesce(p_secret, '')) >= 64 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets WHERE name = 'irp_participacoes_secret' AND decrypted_secret = p_secret);
$$;
REVOKE ALL ON FUNCTION public.validate_irp_participacoes_secret(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_irp_participacoes_secret(text) TO service_role;

-- Só chama a Edge Function quando há trabalho: catálogo do dia ou IRPs na fila.
CREATE OR REPLACE FUNCTION public.dispatch_irp_participacoes_sync() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM public.irp_varredura WHERE vista_em = public.irp_varredura_hoje())
     AND NOT EXISTS (SELECT 1 FROM public.irp_varredura_fila()) THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'irp_participacoes_secret' LIMIT 1;
  IF coalesce(token, '') = '' THEN RAISE EXCEPTION 'Segredo da varredura de IRPs não configurado'; END IF;
  SELECT net.http_post(url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-irp-participacoes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', token),
    body := '{"source": "supabase-cron"}'::jsonb, timeout_milliseconds := 150000) INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_irp_participacoes_sync() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_irp_participacoes_sync() TO service_role;

-- A cada 3 minutos, de 1h às 5h57 de Brasília (4h-8h57 UTC).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'irp-participacoes-sync';
SELECT cron.schedule('irp-participacoes-sync', '*/3 4-8 * * *', 'select public.dispatch_irp_participacoes_sync();');
