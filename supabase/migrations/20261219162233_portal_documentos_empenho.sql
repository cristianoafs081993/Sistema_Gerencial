-- Liga as NPs/RPs (documentos_habeis) aos empenhos, NS e OB usando os
-- "documentos relacionados" de cada empenho no Portal da Transparência.
--
-- O relatório de documentos hábeis do SIAFI não traz o empenho nem a NS/OB de
-- cada DH. O Portal traz, por empenho, as NS (liquidação) e OB (pagamento) com a
-- observação, o processo e o favorecido. A ligação NS/OB -> DH é feita pelo
-- número do processo e pelo favorecido (nome ou dígitos visíveis do CPF/CNPJ).

-- 1. Cache dos documentos relacionados por empenho -----------------------------
CREATE TABLE IF NOT EXISTS public.portal_documentos_empenho (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ug text NOT NULL,
  empenho_numero text NOT NULL,          -- 2026NE000058
  codigo_documento text NOT NULL,        -- 158366264352026NS001905
  documento text NOT NULL,               -- 2026NS001905
  doc_tipo text NOT NULL,                -- NS, OB, DF, DR, GR, GP...
  fase text,                             -- Liquidação, Pagamento
  data_emissao date,
  favorecido_nome text,
  favorecido_codigo text,                -- como o Portal mostra (CPF mascarado)
  valor numeric(15, 2),                  -- valor neste empenho (liquidado ou pago)
  valor_documento numeric(15, 2),        -- valor total do documento (OB)
  observacao text,
  processo text,                         -- como aparece no Portal
  processo_digitos text,                 -- só dígitos, para comparar com o DH
  detalhe_em timestamptz,                -- quando a observação/valor foram lidos
  documento_habil_id text REFERENCES public.documentos_habeis(id) ON DELETE SET NULL,
  vinculo_metodo text,                   -- processo_favorecido, processo_unico, favorecido_valor_data, ns_anterior
  ns_pareada text,                       -- OB: a NS que ela pagou (mesmo empenho)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_portal_documentos_empenho UNIQUE (empenho_numero, ug, documento)
);

CREATE INDEX IF NOT EXISTS idx_portal_docs_empenho_dh ON public.portal_documentos_empenho (documento_habil_id);
CREATE INDEX IF NOT EXISTS idx_portal_docs_empenho_processo ON public.portal_documentos_empenho (processo_digitos);
CREATE INDEX IF NOT EXISTS idx_portal_docs_empenho_documento ON public.portal_documentos_empenho (documento);

CREATE TABLE IF NOT EXISTS public.portal_documentos_empenho_status (
  ug text NOT NULL,
  empenho_numero text NOT NULL,
  sincronizado_em timestamptz,
  documentos integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pendente',
  erro text,
  PRIMARY KEY (ug, empenho_numero)
);

ALTER TABLE public.portal_documentos_empenho ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_documentos_empenho_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura autenticada dos documentos do Portal" ON public.portal_documentos_empenho;
CREATE POLICY "Leitura autenticada dos documentos do Portal" ON public.portal_documentos_empenho
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Leitura autenticada do status do Portal" ON public.portal_documentos_empenho_status;
CREATE POLICY "Leitura autenticada do status do Portal" ON public.portal_documentos_empenho_status
  FOR SELECT TO authenticated USING (true);

-- 2. Marca de origem nos itens e no empenho do DH ------------------------------
-- A importação diária de documentos hábeis apaga os itens do DH antes de regravar;
-- os itens vindos do Portal ficam de fora dessa limpeza.
ALTER TABLE public.documentos_habeis_itens ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'siafi';
ALTER TABLE public.documentos_habeis_itens ADD COLUMN IF NOT EXISTS empenho_numero text;
ALTER TABLE public.documentos_habeis ADD COLUMN IF NOT EXISTS empenho_origem text;

-- 3. Vínculo NS/OB -> DH ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.portal_normalizar_nome(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT nullif(regexp_replace(upper(extensions.unaccent(coalesce(p, ''))), '[^A-Z0-9]+', ' ', 'g'), '')
$$;

CREATE OR REPLACE FUNCTION public.portal_favorecido_confere(
  p_portal_nome text, p_portal_codigo text, p_dh_nome text, p_dh_documento text
) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  WITH v AS (
    SELECT regexp_replace(coalesce(p_portal_codigo, ''), '\D', '', 'g') AS cod,
           regexp_replace(coalesce(p_dh_documento, ''), '\D', '', 'g') AS doc
  )
  SELECT
    btrim(coalesce(public.portal_normalizar_nome(p_portal_nome), '')) <> ''
      AND btrim(public.portal_normalizar_nome(p_portal_nome)) = btrim(coalesce(public.portal_normalizar_nome(p_dh_nome), ''))
    OR (length(v.cod) = 14 AND v.cod = v.doc)
    -- CPF mascarado: ***.249.244-** -> dígitos 4 a 9 do CPF
    OR (length(v.cod) = 6 AND length(v.doc) = 11 AND substr(v.doc, 4, 6) = v.cod)
  FROM v
$$;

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
DECLARE
  r record;
  v_dh text;
  v_metodo text;
  v_ns record;
  v_vinculados integer := 0;
  v_itens integer := 0;
  v_empenhos integer := 0;
BEGIN
  -- Regras 1 e 2: um documento por vez, em ordem de data.
  FOR r IN
    SELECT p.documento, min(p.doc_tipo) AS doc_tipo, min(p.data_emissao) AS data_emissao,
           max(p.favorecido_nome) AS favorecido_nome, max(p.favorecido_codigo) AS favorecido_codigo,
           max(p.processo_digitos) AS processo_digitos,
           sum(coalesce(p.valor, p.valor_documento, 0)) AS valor
    FROM public.portal_documentos_empenho p
    WHERE p.documento_habil_id IS NULL AND p.doc_tipo <> 'OB' AND p.detalhe_em IS NOT NULL
    GROUP BY p.documento
    ORDER BY min(p.data_emissao), p.documento
  LOOP
    v_dh := NULL; v_metodo := NULL;

    IF length(coalesce(r.processo_digitos, '')) >= 15 THEN
      SELECT d.id INTO v_dh
      FROM public.documentos_habeis d
      WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos
        AND public.portal_favorecido_confere(r.favorecido_nome, r.favorecido_codigo, d.favorecido_nome, d.favorecido_documento)
        AND NOT (r.doc_tipo = 'NS' AND r.valor > 0 AND EXISTS (
          SELECT 1 FROM public.portal_documentos_empenho x
          WHERE x.documento_habil_id = d.id AND x.doc_tipo = 'NS' AND x.documento <> r.documento
          GROUP BY x.documento HAVING sum(coalesce(x.valor, 0)) > 0))
      ORDER BY (r.valor = d.valor_original) DESC, abs(coalesce(r.data_emissao, d.data_emissao) - d.data_emissao), d.id
      LIMIT 1;
      IF v_dh IS NOT NULL THEN v_metodo := 'processo_favorecido'; END IF;

      IF v_dh IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM public.documentos_habeis d
           WHERE public.portal_favorecido_confere(r.favorecido_nome, r.favorecido_codigo, d.favorecido_nome, d.favorecido_documento))
         AND (SELECT count(*) FROM public.documentos_habeis d
              WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos) = 1 THEN
        SELECT d.id INTO v_dh FROM public.documentos_habeis d
        WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos;
        v_metodo := 'processo_unico';
      END IF;
    END IF;

    IF v_dh IS NULL AND r.doc_tipo = 'NS' AND r.valor > 0 AND r.data_emissao IS NOT NULL THEN
      SELECT min(d.id), count(*) INTO v_dh, v_vinculados
      FROM public.documentos_habeis d
      WHERE d.valor_original = r.valor
        AND r.data_emissao BETWEEN d.data_emissao AND d.data_emissao + 90
        AND public.portal_favorecido_confere(r.favorecido_nome, r.favorecido_codigo, d.favorecido_nome, d.favorecido_documento)
        AND NOT EXISTS (
          SELECT 1 FROM public.portal_documentos_empenho x
          WHERE x.documento_habil_id = d.id AND x.doc_tipo = 'NS'
          GROUP BY x.documento HAVING sum(coalesce(x.valor, 0)) > 0);
      IF v_vinculados = 1 THEN v_metodo := 'favorecido_valor_data'; ELSE v_dh := NULL; END IF;
      v_vinculados := 0;
    END IF;

    IF v_dh IS NOT NULL THEN
      UPDATE public.portal_documentos_empenho
         SET documento_habil_id = v_dh, vinculo_metodo = v_metodo, updated_at = now()
       WHERE documento = r.documento AND documento_habil_id IS NULL;
      v_itens := v_itens + 1;
    END IF;
  END LOOP;

  -- Regra 3: OB por empenho, em ordem de data.
  FOR r IN
    SELECT p.* FROM public.portal_documentos_empenho p
    WHERE p.documento_habil_id IS NULL AND p.doc_tipo = 'OB' AND p.detalhe_em IS NOT NULL
    ORDER BY p.data_emissao, p.documento
  LOOP
    v_dh := NULL; v_metodo := NULL;

    SELECT ns.documento, ns.documento_habil_id INTO v_ns
    FROM public.portal_documentos_empenho ns
    WHERE ns.ug = r.ug AND ns.empenho_numero = r.empenho_numero
      AND ns.doc_tipo = 'NS' AND ns.documento_habil_id IS NOT NULL
      AND public.portal_normalizar_nome(ns.favorecido_nome) = public.portal_normalizar_nome(r.favorecido_nome)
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
      v_itens := v_itens + 1;
      CONTINUE;
    END IF;

    IF length(coalesce(r.processo_digitos, '')) >= 15 THEN
      SELECT d.id INTO v_dh
      FROM public.documentos_habeis d
      WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos
        AND public.portal_favorecido_confere(r.favorecido_nome, r.favorecido_codigo, d.favorecido_nome, d.favorecido_documento)
      ORDER BY (coalesce(r.valor, r.valor_documento) = d.valor_original) DESC, abs(r.data_emissao - d.data_emissao), d.id
      LIMIT 1;
      IF v_dh IS NOT NULL THEN
        v_metodo := 'processo_favorecido';
      ELSIF NOT EXISTS (
          SELECT 1 FROM public.documentos_habeis d
          WHERE public.portal_favorecido_confere(r.favorecido_nome, r.favorecido_codigo, d.favorecido_nome, d.favorecido_documento))
        AND (SELECT count(*) FROM public.documentos_habeis d
             WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos) = 1 THEN
        SELECT d.id INTO v_dh FROM public.documentos_habeis d
        WHERE regexp_replace(coalesce(d.processo, ''), '\D', '', 'g') = r.processo_digitos;
        v_metodo := 'processo_unico';
      END IF;
    END IF;

    IF v_dh IS NOT NULL THEN
      UPDATE public.portal_documentos_empenho
         SET documento_habil_id = v_dh, vinculo_metodo = v_metodo, updated_at = now()
       WHERE id = r.id;
      v_itens := v_itens + 1;
    END IF;
  END LOOP;
  v_vinculados := v_itens;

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

  RETURN jsonb_build_object('vinculados', v_vinculados, 'itens', v_itens, 'dhs_com_empenho', v_empenhos);
END $$;

REVOKE ALL ON FUNCTION public.vincular_documentos_portal_aos_dhs() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vincular_documentos_portal_aos_dhs() TO service_role;

-- 4. Agendamento --------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'portal_documentos_empenho_secret') THEN
    PERFORM vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'portal_documentos_empenho_secret',
      'Autenticação interna da sincronização de NS/OB por empenho no Portal da Transparência');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.validate_portal_documentos_empenho_secret(p_secret text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT length(coalesce(p_secret, '')) >= 64 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets WHERE name = 'portal_documentos_empenho_secret' AND decrypted_secret = p_secret);
$$;
REVOKE ALL ON FUNCTION public.validate_portal_documentos_empenho_secret(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_portal_documentos_empenho_secret(text) TO service_role;

CREATE OR REPLACE FUNCTION public.dispatch_portal_documentos_empenho_sync() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'portal_documentos_empenho_secret' LIMIT 1;
  IF coalesce(token, '') = '' THEN RAISE EXCEPTION 'Segredo da sincronização do Portal não configurado'; END IF;
  SELECT net.http_post(url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/sync-portal-documentos-empenho',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', token),
    body := '{"source": "supabase-cron"}'::jsonb, timeout_milliseconds := 150000) INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_portal_documentos_empenho_sync() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_portal_documentos_empenho_sync() TO service_role;

-- A cada 20 minutos entre 7h e 22h de Brasília (10h-01h UTC). Cada execução
-- atualiza os empenhos mais antigos dentro de um limite de chamadas ao Portal.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'portal-documentos-empenho-sync';
SELECT cron.schedule('portal-documentos-empenho-sync', '*/20 0,10-23 * * *', 'select public.dispatch_portal_documentos_empenho_sync();');
