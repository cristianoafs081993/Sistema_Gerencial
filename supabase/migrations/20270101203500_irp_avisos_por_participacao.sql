-- Seguir IRP manualmente saiu da tela: a lista e os avisos passam a vir da participação do campus.
-- A rotina diária (sync-irp-participacoes) grava o aviso quando a situação da IRP muda.
-- A tabela irp_acompanhamentos fica como histórico, sem leitura nem escrita pelo site.

-- Igual à da 20270101193000, mais o registro em irp_status_eventos.
CREATE OR REPLACE FUNCTION public.irp_varredura_concluir(
  p_uasg text, p_ano integer, p_seq integer, p_situacao text, p_participacoes jsonb
) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_anterior text;
BEGIN
  SELECT situacao_verificada INTO v_anterior FROM public.irp_varredura
   WHERE uasg_gerenciadora = p_uasg AND ano_irp = p_ano AND sequencial_irp = p_seq;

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

  -- Primeira leitura (situação anterior nula) não é mudança.
  IF lower(v_anterior) <> lower(p_situacao) THEN
    INSERT INTO public.irp_status_eventos (
      campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp, numero_irp,
      nome_uasg_gerenciadora, titulo, situacao_anterior, situacao_nova)
    SELECT p.uasg_participante, p_uasg, p_ano, p_seq, coalesce(p.numero_irp, p_seq || '/' || p_ano),
      p.nome_uasg_gerenciadora, p.titulo, v_anterior, p_situacao
    FROM public.irp_participacoes_ifrn p
    JOIN public.licitacoes_pncp_uasgs u ON u.codigo_uasg = p.uasg_participante
    WHERE p.uasg_gerenciadora = p_uasg AND p.ano_irp = p_ano AND p.sequencial_irp = p_seq;
  END IF;

  UPDATE public.irp_varredura
     SET verificada_em = now(), situacao_verificada = p_situacao, tentativas = 0,
         proxima_tentativa_em = now(), erro = NULL
   WHERE uasg_gerenciadora = p_uasg AND ano_irp = p_ano AND sequencial_irp = p_seq;
END $$;

-- A conferência das IRPs seguidas, a cada 30 minutos, perde a função.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'monitor-irps-acompanhadas';

-- Igual à da 20270101200416, mas também procura o pregão das IRPs do próprio IFRN sem participação
-- de outro campus, que aparecem na aba IFRN.
CREATE OR REPLACE FUNCTION public.irp_pregoes_fila()
RETURNS TABLE (uasg_gerenciadora text, ano_irp integer, sequencial_irp integer, tipo_contratacao text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT DISTINCT ON (v.uasg_gerenciadora, v.ano_irp, v.sequencial_irp)
         v.uasg_gerenciadora, v.ano_irp, v.sequencial_irp, p.tipo_contratacao
  FROM public.irp_varredura v
  LEFT JOIN public.irp_participacoes_ifrn p USING (uasg_gerenciadora, ano_irp, sequencial_irp)
  LEFT JOIN public.irp_pregoes g USING (uasg_gerenciadora, ano_irp, sequencial_irp)
  WHERE v.situacao ILIKE 'finalizada%'
    AND (p.uasg_participante IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.licitacoes_pncp_uasgs u WHERE u.codigo_uasg = v.uasg_gerenciadora))
    AND (g.uasg_gerenciadora IS NULL OR (
      g.proxima_tentativa_em <= now()
      AND (g.verificado_em IS NULL
        OR (g.verificado_em AT TIME ZONE 'America/Fortaleza')::date
           <= public.irp_varredura_hoje() - CASE WHEN g.encerrado THEN 7 ELSE 1 END)
    ))
$$;
