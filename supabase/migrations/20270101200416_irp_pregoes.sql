-- Pregão (ou outra contratação) gerado por cada IRP finalizada com participação do IFRN.
-- A compra costuma ter o mesmo número da IRP na mesma UASG. Quando não tem (ou foi revogada),
-- a rotina procura na UASG pelo número do processo. `ligacao` diz como a compra foi encontrada.
-- Gravado pela Edge Function sync-irp-participacoes na rotina da madrugada.

CREATE TABLE public.irp_pregoes (
  uasg_gerenciadora text NOT NULL,
  ano_irp integer NOT NULL,
  sequencial_irp integer NOT NULL,
  id_compra text,
  ligacao text CHECK (ligacao IN ('numero-e-processo', 'numero', 'processo')),
  processo_irp text,
  finalizada_em timestamp,
  publicado boolean NOT NULL DEFAULT false,
  modalidade text,
  numero_controle_pncp text,
  processo text,
  objeto text,
  situacao_compra text,
  valor_estimado numeric,
  valor_homologado numeric,
  data_publicacao timestamp,
  data_abertura_propostas timestamp,
  data_encerramento_propostas timestamp,
  total_itens integer NOT NULL DEFAULT 0,
  itens_homologados integer NOT NULL DEFAULT 0,
  itens_desertos integer NOT NULL DEFAULT 0,
  itens_fracassados integer NOT NULL DEFAULT 0,
  itens_cancelados integer NOT NULL DEFAULT 0,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  encerrado boolean NOT NULL DEFAULT false,
  verificado_em timestamptz,
  proxima_tentativa_em timestamptz NOT NULL DEFAULT now(),
  erro text,
  PRIMARY KEY (uasg_gerenciadora, ano_irp, sequencial_irp),
  FOREIGN KEY (uasg_gerenciadora, ano_irp, sequencial_irp)
    REFERENCES public.irp_varredura (uasg_gerenciadora, ano_irp, sequencial_irp) ON DELETE CASCADE
);

ALTER TABLE public.irp_pregoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.irp_pregoes FROM anon, authenticated;
GRANT SELECT ON public.irp_pregoes TO authenticated;
GRANT ALL ON public.irp_pregoes TO service_role;
CREATE POLICY irp_pregoes_leitura ON public.irp_pregoes FOR SELECT TO authenticated USING (true);

-- Em aberto: uma leitura por dia. Encerrado (todos os itens com resultado): uma por semana,
-- porque o órgão ainda pode anular ou refazer um item.
CREATE OR REPLACE FUNCTION public.irp_pregoes_fila()
RETURNS TABLE (uasg_gerenciadora text, ano_irp integer, sequencial_irp integer, tipo_contratacao text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT DISTINCT ON (v.uasg_gerenciadora, v.ano_irp, v.sequencial_irp)
         v.uasg_gerenciadora, v.ano_irp, v.sequencial_irp, p.tipo_contratacao
  FROM public.irp_varredura v
  JOIN public.irp_participacoes_ifrn p USING (uasg_gerenciadora, ano_irp, sequencial_irp)
  LEFT JOIN public.irp_pregoes g USING (uasg_gerenciadora, ano_irp, sequencial_irp)
  WHERE v.situacao ILIKE 'finalizada%'
    AND (g.uasg_gerenciadora IS NULL OR (
      g.proxima_tentativa_em <= now()
      AND (g.verificado_em IS NULL
        OR (g.verificado_em AT TIME ZONE 'America/Fortaleza')::date
           <= public.irp_varredura_hoje() - CASE WHEN g.encerrado THEN 7 ELSE 1 END)
    ))
$$;
REVOKE ALL ON FUNCTION public.irp_pregoes_fila() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.irp_pregoes_fila() TO service_role;

-- Igual à anterior, mas também chama a função quando só faltam pregões.
CREATE OR REPLACE FUNCTION public.dispatch_irp_participacoes_sync() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM public.irp_varredura WHERE vista_em = public.irp_varredura_hoje())
     AND NOT EXISTS (SELECT 1 FROM public.irp_varredura_fila())
     AND NOT EXISTS (SELECT 1 FROM public.irp_pregoes_fila()) THEN
    RETURN NULL;
  END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'irp_participacoes_secret' LIMIT 1;
  IF coalesce(token, '') = '' THEN RAISE EXCEPTION 'Segredo da varredura de IRPs não configurado'; END IF;
  SELECT net.http_post(url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-irp-participacoes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', token),
    body := '{"source": "supabase-cron"}'::jsonb, timeout_milliseconds := 150000) INTO request_id;
  RETURN request_id;
END $$;
