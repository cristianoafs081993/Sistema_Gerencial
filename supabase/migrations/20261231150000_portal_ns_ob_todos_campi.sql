-- NS/OB do Portal da Transparência para os 24 campi (antes só Currais Novos, 158366).
--
-- A Edge Function sync-portal-documentos-empenho passa a ler todas as UGs com empenhos
-- no SIAGES (~9.900 empenhos de 2026 e restos a pagar com movimento). Como só Currais
-- Novos tem RP/NP em documentos_habeis, e o id da RP/NP não traz a UG, o vínculo NS/OB ->
-- RP/NP continua restrito a 158366: as NS/OB dos outros campi ficam em
-- portal_documentos_empenho sem documento_habil_id, consultáveis pelos comandos conns e
-- conob da extensão. A sincronização e o vínculo passam a rodar também de madrugada
-- (o Portal aceita mais chamadas por minuto entre 0h e 6h), para a carga inicial andar
-- mais rápido.

CREATE OR REPLACE FUNCTION public.vincular_documentos_portal_aos_dhs()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
-- Regras, validadas com os empenhos 2026NE000058 e 2026NE000009 de Currais Novos:
-- 1. NS (e DARF/GRU etc.): processo da observação + favorecido. Como a observação
--    às vezes é copiada do mês anterior, uma NS positiva não vai para um DH que já
--    tem outra NS positiva; nesse caso cai na regra 2.
-- 2. NS sem processo útil: favorecido + mesmo valor + até 90 dias depois do DH,
--    só quando há um único DH sem NS possível.
-- 3. OB: paga a NS mais antiga ainda sem OB do mesmo empenho e favorecido, com o
--    mesmo valor e até 60 dias antes (a observação da OB é a menos confiável).
--    Sem NS correspondente, usa processo + favorecido.
-- Retenções e listas (favorecido sem DH, ex.: Banco do Brasil) ficam com o DH do
-- processo quando ele é o único.
-- Só documentos das UGs em v_ugs_com_dh entram no vínculo (as RP/NP de outros campi não estão na base).
-- Favorecido confere (mesma regra de portal_favorecido_confere): nome normalizado igual,
-- ou CNPJ igual, ou os 6 dígitos visíveis do CPF mascarado (***.249.244-**) iguais aos
-- dígitos 4 a 9 do CPF do DH.
DECLARE
  r record;
  v_dh text;
  v_metodo text;
  v_ns record;
  v_count integer;
  v_vinculados integer := 0;
  v_itens integer := 0;
  v_empenhos integer := 0;
  -- UGs cujos documentos hábeis (RP/NP) estão em documentos_habeis. O id da RP/NP não traz a
  -- UG, então NS/OB de outros campi não podem ser ligadas a eles.
  v_ugs_com_dh text[] := ARRAY['158366'];
BEGIN
  DROP TABLE IF EXISTS pg_temp.portal_vinculo_dh;
  CREATE TEMP TABLE portal_vinculo_dh ON COMMIT DROP AS
  SELECT d.id,
         regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') AS processo_digitos,
         btrim(coalesce(public.portal_normalizar_nome(d.favorecido_nome), '')) AS nome,
         regexp_replace(coalesce(d.favorecido_documento, ''), '\D', '', 'g') AS doc,
         d.valor_original,
         d.data_emissao
  FROM public.documentos_habeis d;
  CREATE INDEX ON pg_temp.portal_vinculo_dh (processo_digitos);
  CREATE INDEX ON pg_temp.portal_vinculo_dh (nome);
  CREATE INDEX ON pg_temp.portal_vinculo_dh (doc);
  ANALYZE pg_temp.portal_vinculo_dh;

  -- Regras 1 e 2: um documento por vez, em ordem de data.
  FOR r IN
    SELECT q.*,
           btrim(coalesce(public.portal_normalizar_nome(q.favorecido_nome), '')) AS nome,
           regexp_replace(coalesce(q.favorecido_codigo, ''), '\D', '', 'g') AS cod
    FROM (
      SELECT p.documento, min(p.doc_tipo) AS doc_tipo, min(p.data_emissao) AS data_emissao,
             max(p.favorecido_nome) AS favorecido_nome, max(p.favorecido_codigo) AS favorecido_codigo,
             max(p.processo_digitos) AS processo_digitos,
             sum(coalesce(p.valor, p.valor_documento, 0)) AS valor
      FROM public.portal_documentos_empenho p
      WHERE p.documento_habil_id IS NULL AND p.doc_tipo <> 'OB' AND p.detalhe_em IS NOT NULL
        AND p.ug = ANY (v_ugs_com_dh)
      GROUP BY p.documento
    ) q
    ORDER BY q.data_emissao, q.documento
  LOOP
    v_dh := NULL; v_metodo := NULL;

    IF length(coalesce(r.processo_digitos, '')) >= 15 THEN
      SELECT d.id INTO v_dh
      FROM pg_temp.portal_vinculo_dh d
      WHERE d.processo_digitos = r.processo_digitos
        AND ((r.nome <> '' AND r.nome = d.nome)
             OR (length(r.cod) = 14 AND r.cod = d.doc)
             OR (length(r.cod) = 6 AND length(d.doc) = 11 AND substr(d.doc, 4, 6) = r.cod))
        AND NOT (r.doc_tipo = 'NS' AND r.valor > 0 AND EXISTS (
          SELECT 1 FROM public.portal_documentos_empenho x
          WHERE x.documento_habil_id = d.id AND x.doc_tipo = 'NS' AND x.documento <> r.documento
          GROUP BY x.documento HAVING sum(coalesce(x.valor, 0)) > 0))
      ORDER BY (r.valor = d.valor_original) DESC, abs(coalesce(r.data_emissao, d.data_emissao) - d.data_emissao), d.id
      LIMIT 1;
      IF v_dh IS NOT NULL THEN v_metodo := 'processo_favorecido'; END IF;

      IF v_dh IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM pg_temp.portal_vinculo_dh d
           WHERE (r.nome <> '' AND r.nome = d.nome)
              OR (length(r.cod) = 14 AND r.cod = d.doc)
              OR (length(r.cod) = 6 AND length(d.doc) = 11 AND substr(d.doc, 4, 6) = r.cod))
         AND (SELECT count(*) FROM pg_temp.portal_vinculo_dh d WHERE d.processo_digitos = r.processo_digitos) = 1 THEN
        SELECT d.id INTO v_dh FROM pg_temp.portal_vinculo_dh d WHERE d.processo_digitos = r.processo_digitos;
        v_metodo := 'processo_unico';
      END IF;
    END IF;

    IF v_dh IS NULL AND r.doc_tipo = 'NS' AND r.valor > 0 AND r.data_emissao IS NOT NULL THEN
      SELECT min(d.id), count(*) INTO v_dh, v_count
      FROM pg_temp.portal_vinculo_dh d
      WHERE d.valor_original = r.valor
        AND r.data_emissao BETWEEN d.data_emissao AND d.data_emissao + 90
        AND ((r.nome <> '' AND r.nome = d.nome)
             OR (length(r.cod) = 14 AND r.cod = d.doc)
             OR (length(r.cod) = 6 AND length(d.doc) = 11 AND substr(d.doc, 4, 6) = r.cod))
        AND NOT EXISTS (
          SELECT 1 FROM public.portal_documentos_empenho x
          WHERE x.documento_habil_id = d.id AND x.doc_tipo = 'NS'
          GROUP BY x.documento HAVING sum(coalesce(x.valor, 0)) > 0);
      IF v_count = 1 THEN v_metodo := 'favorecido_valor_data'; ELSE v_dh := NULL; END IF;
    END IF;

    IF v_dh IS NOT NULL THEN
      UPDATE public.portal_documentos_empenho
         SET documento_habil_id = v_dh, vinculo_metodo = v_metodo, updated_at = now()
       WHERE documento = r.documento AND documento_habil_id IS NULL;
      v_vinculados := v_vinculados + 1;
    END IF;
  END LOOP;

  -- Regra 3: OB por empenho, em ordem de data.
  FOR r IN
    SELECT p.*,
           btrim(coalesce(public.portal_normalizar_nome(p.favorecido_nome), '')) AS nome,
           public.portal_normalizar_nome(p.favorecido_nome) AS nome_ns,
           regexp_replace(coalesce(p.favorecido_codigo, ''), '\D', '', 'g') AS cod
    FROM public.portal_documentos_empenho p
    WHERE p.documento_habil_id IS NULL AND p.doc_tipo = 'OB' AND p.detalhe_em IS NOT NULL
      AND p.ug = ANY (v_ugs_com_dh)
    ORDER BY p.data_emissao, p.documento
  LOOP
    v_dh := NULL; v_metodo := NULL;

    SELECT ns.documento, ns.documento_habil_id INTO v_ns
    FROM public.portal_documentos_empenho ns
    WHERE ns.ug = r.ug AND ns.empenho_numero = r.empenho_numero
      AND ns.doc_tipo = 'NS' AND ns.documento_habil_id IS NOT NULL
      AND public.portal_normalizar_nome(ns.favorecido_nome) = r.nome_ns
      AND ns.valor = coalesce(r.valor, r.valor_documento)
      AND r.data_emissao BETWEEN ns.data_emissao AND ns.data_emissao + 60
      AND NOT EXISTS (
        SELECT 1 FROM public.portal_documentos_empenho ob
        WHERE ob.ug = ns.ug AND ob.empenho_numero = ns.empenho_numero AND ob.ns_pareada = ns.documento)
    ORDER BY ns.data_emissao, ns.documento
    LIMIT 1;

    IF v_ns.documento IS NOT NULL THEN
      UPDATE public.portal_documentos_empenho
         SET documento_habil_id = v_ns.documento_habil_id, vinculo_metodo = 'ns_anterior',
             ns_pareada = v_ns.documento, updated_at = now()
       WHERE id = r.id;
      v_vinculados := v_vinculados + 1;
      CONTINUE;
    END IF;

    IF length(coalesce(r.processo_digitos, '')) >= 15 THEN
      SELECT d.id INTO v_dh
      FROM pg_temp.portal_vinculo_dh d
      WHERE d.processo_digitos = r.processo_digitos
        AND ((r.nome <> '' AND r.nome = d.nome)
             OR (length(r.cod) = 14 AND r.cod = d.doc)
             OR (length(r.cod) = 6 AND length(d.doc) = 11 AND substr(d.doc, 4, 6) = r.cod))
      ORDER BY (coalesce(r.valor, r.valor_documento) = d.valor_original) DESC, abs(r.data_emissao - d.data_emissao), d.id
      LIMIT 1;
      IF v_dh IS NOT NULL THEN
        v_metodo := 'processo_favorecido';
      ELSIF NOT EXISTS (
          SELECT 1 FROM pg_temp.portal_vinculo_dh d
          WHERE (r.nome <> '' AND r.nome = d.nome)
             OR (length(r.cod) = 14 AND r.cod = d.doc)
             OR (length(r.cod) = 6 AND length(d.doc) = 11 AND substr(d.doc, 4, 6) = r.cod))
        AND (SELECT count(*) FROM pg_temp.portal_vinculo_dh d WHERE d.processo_digitos = r.processo_digitos) = 1 THEN
        SELECT d.id INTO v_dh FROM pg_temp.portal_vinculo_dh d WHERE d.processo_digitos = r.processo_digitos;
        v_metodo := 'processo_unico';
      END IF;
    END IF;

    IF v_dh IS NOT NULL THEN
      UPDATE public.portal_documentos_empenho
         SET documento_habil_id = v_dh, vinculo_metodo = v_metodo, updated_at = now()
       WHERE id = r.id;
      v_vinculados := v_vinculados + 1;
    END IF;
  END LOOP;

  -- Itens do DH (NS/OB/DARF...) vindos do Portal. Um documento pode tocar mais de
  -- um empenho: soma os valores e lista os empenhos.
  INSERT INTO public.documentos_habeis_itens (id, documento_habil_id, doc_tipo, data_emissao, valor, observacao, origem, empenho_numero, updated_at)
  SELECT p.documento, min(p.documento_habil_id), min(p.doc_tipo), min(p.data_emissao),
         CASE WHEN min(p.doc_tipo) = 'OB' THEN coalesce(max(p.valor_documento), sum(coalesce(p.valor, 0))) ELSE sum(coalesce(p.valor, p.valor_documento, 0)) END,
         max(p.observacao), 'portal_transparencia',
         string_agg(DISTINCT p.empenho_numero, ', ' ORDER BY p.empenho_numero), now()
  FROM public.portal_documentos_empenho p
  WHERE p.documento_habil_id IS NOT NULL
  GROUP BY p.documento
  ON CONFLICT (id) DO UPDATE SET
    documento_habil_id = EXCLUDED.documento_habil_id,
    doc_tipo = EXCLUDED.doc_tipo,
    data_emissao = EXCLUDED.data_emissao,
    valor = EXCLUDED.valor,
    observacao = coalesce(EXCLUDED.observacao, public.documentos_habeis_itens.observacao),
    origem = EXCLUDED.origem,
    empenho_numero = EXCLUDED.empenho_numero,
    updated_at = now();
  GET DIAGNOSTICS v_itens = ROW_COUNT;

  -- Empenho do DH: o das NS (liquidação); sem NS, o das OB.
  WITH emp AS (
    SELECT p.documento_habil_id AS dh_id,
           string_agg(DISTINCT p.empenho_numero, ', ' ORDER BY p.empenho_numero)
             FILTER (WHERE p.doc_tipo = 'NS' AND coalesce(p.valor, 0) > 0) AS ns_empenhos,
           string_agg(DISTINCT p.empenho_numero, ', ' ORDER BY p.empenho_numero) AS todos
    FROM public.portal_documentos_empenho p
    WHERE p.documento_habil_id IS NOT NULL
    GROUP BY p.documento_habil_id
  )
  UPDATE public.documentos_habeis d
     SET empenho_numero = coalesce(emp.ns_empenhos, emp.todos),
         empenho_origem = 'portal_transparencia'
    FROM emp
   WHERE d.id = emp.dh_id
     AND (coalesce(d.empenho_numero, '') = '' OR d.empenho_origem = 'portal_transparencia')
     AND d.empenho_numero IS DISTINCT FROM coalesce(emp.ns_empenhos, emp.todos);
  GET DIAGNOSTICS v_empenhos = ROW_COUNT;

  DROP TABLE IF EXISTS pg_temp.portal_vinculo_dh;
  RETURN jsonb_build_object('vinculados', v_vinculados, 'itens', v_itens, 'dhs_com_empenho', v_empenhos);
END $$;

REVOKE ALL ON FUNCTION public.vincular_documentos_portal_aos_dhs() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vincular_documentos_portal_aos_dhs() TO service_role;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'portal-documentos-empenho-sync';
SELECT cron.schedule('portal-documentos-empenho-sync', '*/20 * * * *', 'select public.dispatch_portal_documentos_empenho_sync();');
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'portal-documentos-vincular-dhs';
SELECT cron.schedule('portal-documentos-vincular-dhs', '10,30,50 * * * *', 'select public.vincular_documentos_portal_aos_dhs();');
