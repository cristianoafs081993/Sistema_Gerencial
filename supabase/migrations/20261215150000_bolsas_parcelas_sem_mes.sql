-- Bolsas passam a trabalhar só com parcelas, sem mês de referência.
-- * A "competência" do projeto vira a Nª parcela (bolsa_competencias.numero): o orientador envia os
--   documentos da parcela N e a coordenação aprova, liberando a parcela N dos bolsistas escolhidos.
-- * bolsa_parcelas.numero passa a ser o número da parcela no projeto (não mais a sequência do bolsista).
-- * O bolsista entra a partir de uma parcela do projeto (primeira_parcela) em vez de um mês de início.
-- * O lote junta parcelas liberadas do mesmo empenho, de qualquer número.
-- Depende de 20261215140000 (bolsa_checar_orcamento).

-- 1. Novas colunas
ALTER TABLE public.bolsa_competencias ADD COLUMN IF NOT EXISTS numero integer;
ALTER TABLE public.bolsa_bolsistas ADD COLUMN IF NOT EXISTS primeira_parcela integer NOT NULL DEFAULT 1;

-- 2. Converte os dados: em cada projeto, os meses usados (parcelas e competências) viram 1, 2, 3...
WITH meses AS (
  SELECT projeto_id, ano, mes FROM public.bolsa_parcelas
  UNION
  SELECT projeto_id, ano, mes FROM public.bolsa_competencias
), numerados AS (
  SELECT projeto_id, ano, mes, dense_rank() OVER (PARTITION BY projeto_id ORDER BY ano, mes)::integer AS numero
  FROM meses
)
UPDATE public.bolsa_competencias c SET numero = n.numero
FROM numerados n WHERE n.projeto_id = c.projeto_id AND n.ano = c.ano AND n.mes = c.mes;

ALTER TABLE public.bolsa_parcelas DROP CONSTRAINT IF EXISTS bolsa_parcelas_bolsista_id_numero_key;

WITH meses AS (
  SELECT projeto_id, ano, mes FROM public.bolsa_parcelas
  UNION
  SELECT projeto_id, ano, mes FROM public.bolsa_competencias
), numerados AS (
  SELECT projeto_id, ano, mes, dense_rank() OVER (PARTITION BY projeto_id ORDER BY ano, mes)::integer AS numero
  FROM meses
)
UPDATE public.bolsa_parcelas pa SET numero = n.numero
FROM numerados n WHERE n.projeto_id = pa.projeto_id AND n.ano = pa.ano AND n.mes = pa.mes;

UPDATE public.bolsa_bolsistas b
SET primeira_parcela = coalesce((SELECT min(pa.numero) FROM public.bolsa_parcelas pa WHERE pa.bolsista_id = b.id), 1);

-- 3. Restrições novas e remoção do mês
ALTER TABLE public.bolsa_competencias ALTER COLUMN numero SET NOT NULL;
ALTER TABLE public.bolsa_competencias ADD CONSTRAINT bolsa_competencias_numero_check CHECK (numero >= 1);
ALTER TABLE public.bolsa_competencias DROP CONSTRAINT IF EXISTS bolsa_competencias_projeto_id_ano_mes_key;
ALTER TABLE public.bolsa_competencias ADD CONSTRAINT bolsa_competencias_projeto_numero_key UNIQUE (projeto_id, numero);
DROP INDEX IF EXISTS public.bolsa_competencias_campus_mes_idx;
ALTER TABLE public.bolsa_competencias DROP COLUMN ano, DROP COLUMN mes;
CREATE INDEX IF NOT EXISTS bolsa_competencias_campus_idx ON public.bolsa_competencias (org_id, campus_uasg, situacao);

ALTER TABLE public.bolsa_parcelas ADD CONSTRAINT bolsa_parcelas_bolsista_id_numero_key UNIQUE (bolsista_id, numero);
DROP INDEX IF EXISTS public.bolsa_parcelas_projeto_mes_idx;
ALTER TABLE public.bolsa_parcelas DROP COLUMN ano, DROP COLUMN mes;
CREATE INDEX IF NOT EXISTS bolsa_parcelas_projeto_numero_idx ON public.bolsa_parcelas (projeto_id, numero, situacao);

ALTER TABLE public.bolsa_bolsistas ADD CONSTRAINT bolsa_bolsistas_primeira_parcela_check CHECK (primeira_parcela >= 1);
ALTER TABLE public.bolsa_bolsistas DROP CONSTRAINT IF EXISTS bolsa_bolsistas_check;
ALTER TABLE public.bolsa_bolsistas DROP COLUMN inicio_ano, DROP COLUMN inicio_mes;

DROP INDEX IF EXISTS public.bolsa_lotes_pagamento_campus_idx;
ALTER TABLE public.bolsa_lotes_pagamento DROP COLUMN ano, DROP COLUMN mes;
CREATE INDEX IF NOT EXISTS bolsa_lotes_pagamento_campus_idx ON public.bolsa_lotes_pagamento (org_id, campus_uasg, created_at DESC);

-- 4. Funções
DROP FUNCTION IF EXISTS public.bolsa_abrir_competencia(uuid, integer, integer, date);

-- Abre a parcela N do projeto (sem número: a próxima) e copia a lista de documentos pedidos.
CREATE OR REPLACE FUNCTION public.bolsa_abrir_competencia(p_projeto_id uuid, p_numero integer DEFAULT NULL, p_prazo date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_numero integer;
BEGIN
  IF NOT public.bolsa_pode_gerir_projeto(p_projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto abre a parcela.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.bolsa_projetos WHERE id = p_projeto_id FOR UPDATE;
  v_numero := coalesce(p_numero, (SELECT coalesce(max(numero), 0) + 1 FROM public.bolsa_competencias WHERE projeto_id = p_projeto_id));
  IF v_numero < 1 THEN
    RAISE EXCEPTION 'Número de parcela inválido.' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO v_id FROM public.bolsa_competencias WHERE projeto_id = p_projeto_id AND numero = v_numero;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.bolsa_competencias (projeto_id, org_id, campus_uasg, numero, prazo)
  SELECT p.id, p.org_id, p.campus_uasg, v_numero, p_prazo FROM public.bolsa_projetos p WHERE p.id = p_projeto_id
  RETURNING id INTO v_id;

  INSERT INTO public.bolsa_competencia_documentos (competencia_id, projeto_id, modelo_id, titulo, instrucoes, obrigatorio, anexar_no_suap, ordem)
  SELECT v_id, m.projeto_id, m.id, m.titulo, m.instrucoes, m.obrigatorio, m.anexar_no_suap, m.ordem
  FROM public.bolsa_projeto_documentos_modelo m
  WHERE m.projeto_id = p_projeto_id;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor, detalhes)
  VALUES (p_projeto_id, v_id, 'parcela_aberta', (SELECT auth.uid()), jsonb_build_object('numero', v_numero));
  RETURN v_id;
END;
$$;

-- Coordenação aprova a parcela N e libera a parcela N dos bolsistas escolhidos.
CREATE OR REPLACE FUNCTION public.bolsa_aprovar_competencia(p_competencia_id uuid, p_bolsista_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.bolsa_competencias%ROWTYPE;
  v_liberadas integer;
BEGIN
  SELECT * INTO v_comp FROM public.bolsa_competencias WHERE id = p_competencia_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_comp.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto aprova a parcela.' USING ERRCODE = '42501';
  END IF;
  IF v_comp.situacao NOT IN ('enviada', 'com_pendencia', 'aberta', 'aprovada') THEN
    RAISE EXCEPTION 'A parcela não pode ser aprovada nesta situação (%).', v_comp.situacao USING ERRCODE = '22023';
  END IF;

  UPDATE public.bolsa_competencias
  SET situacao = 'aprovada', avaliado_em = now(), avaliado_por = (SELECT auth.uid())
  WHERE id = p_competencia_id;

  UPDATE public.bolsa_parcelas pa
  SET situacao = 'liberada', competencia_id = p_competencia_id
  FROM public.bolsa_bolsistas b
  WHERE pa.bolsista_id = b.id
    AND b.projeto_id = v_comp.projeto_id
    AND b.id = ANY (coalesce(p_bolsista_ids, ARRAY[]::uuid[]))
    AND pa.numero = v_comp.numero
    AND pa.situacao = 'prevista';
  GET DIAGNOSTICS v_liberadas = ROW_COUNT;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor, detalhes)
  VALUES (v_comp.projeto_id, p_competencia_id, 'parcela_aprovada', (SELECT auth.uid()),
    jsonb_build_object('numero', v_comp.numero, 'parcelas_liberadas', v_liberadas, 'bolsistas', to_jsonb(coalesce(p_bolsista_ids, ARRAY[]::uuid[]))));

  RETURN v_liberadas;
END;
$$;

-- Cria um lote com parcelas liberadas do campus, todas do mesmo empenho.
CREATE OR REPLACE FUNCTION public.bolsa_criar_lote(p_parcela_ids uuid[], p_processo_suap text DEFAULT '')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lote uuid;
  v_total numeric(14, 2);
  v_qtd integer;
  v_empenho text;
  v_org uuid;
  v_campus text;
BEGIN
  IF p_parcela_ids IS NULL OR cardinality(p_parcela_ids) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos uma parcela.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.bolsa_parcelas WHERE id = ANY (p_parcela_ids) FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.bolsa_parcelas pa
    WHERE pa.id = ANY (p_parcela_ids)
      AND (pa.situacao <> 'liberada' OR pa.lote_id IS NOT NULL OR NOT public.bolsa_pode_gerir_projeto(pa.projeto_id))
  ) THEN
    RAISE EXCEPTION 'Há parcela fora da situação liberada ou de projeto que você não coordena.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), sum(pa.valor), min(p.empenho), min(p.org_id::text)::uuid, min(p.campus_uasg)
  INTO v_qtd, v_total, v_empenho, v_org, v_campus
  FROM public.bolsa_parcelas pa
  JOIN public.bolsa_projetos p ON p.id = pa.projeto_id
  WHERE pa.id = ANY (p_parcela_ids);

  IF v_qtd <> cardinality(p_parcela_ids) THEN
    RAISE EXCEPTION 'Parcela não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF (
    SELECT count(DISTINCT (upper(btrim(p.empenho)), p.org_id, p.campus_uasg))
    FROM public.bolsa_parcelas pa
    JOIN public.bolsa_projetos p ON p.id = pa.projeto_id
    WHERE pa.id = ANY (p_parcela_ids)
  ) > 1 THEN
    RAISE EXCEPTION 'Um lote junta parcelas do mesmo empenho.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.bolsa_lotes_pagamento (org_id, campus_uasg, empenho, processo_suap, total, created_by)
  VALUES (v_org, v_campus, v_empenho, coalesce(p_processo_suap, ''), v_total, (SELECT auth.uid()))
  RETURNING id INTO v_lote;

  UPDATE public.bolsa_parcelas SET situacao = 'em_processo', lote_id = v_lote WHERE id = ANY (p_parcela_ids);

  INSERT INTO public.bolsa_eventos (lote_id, tipo, autor, detalhes)
  VALUES (v_lote, 'lote_criado', (SELECT auth.uid()), jsonb_build_object('parcelas', v_qtd, 'total', v_total));

  RETURN v_lote;
END;
$$;

-- Refaz as parcelas previstas de um bolsista: a partir da parcela primeira_parcela do projeto,
-- pulando números que o bolsista já usou (liberadas, em processo, pagas ou canceladas).
CREATE OR REPLACE FUNCTION public.bolsa_gerar_parcelas(p_bolsista_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b public.bolsa_bolsistas%ROWTYPE;
  v_numero integer;
  v_ocupadas integer;
  v_criadas integer := 0;
  v_orcamento numeric(14, 2);
  v_total_antes numeric(14, 2);
BEGIN
  SELECT * INTO v_b FROM public.bolsa_bolsistas WHERE id = p_bolsista_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bolsista não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_b.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto altera as parcelas.' USING ERRCODE = '42501';
  END IF;

  SELECT orcamento_total INTO v_orcamento FROM public.bolsa_projetos WHERE id = v_b.projeto_id FOR UPDATE;
  SELECT coalesce(sum(valor), 0) INTO v_total_antes
  FROM public.bolsa_parcelas WHERE projeto_id = v_b.projeto_id AND situacao <> 'cancelada';

  DELETE FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND situacao = 'prevista';

  IF NOT v_b.recebe_bolsa OR v_b.situacao <> 'ativo' OR v_b.numero_parcelas = 0 THEN
    RETURN 0;  -- só remove parcelas: nunca passa do orçamento.
  END IF;

  SELECT count(*) INTO v_ocupadas
  FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND situacao <> 'cancelada';

  v_numero := greatest(v_b.primeira_parcela, 1);
  WHILE v_ocupadas + v_criadas < v_b.numero_parcelas AND v_numero < v_b.primeira_parcela + 240 LOOP
    IF NOT EXISTS (SELECT 1 FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND numero = v_numero) THEN
      INSERT INTO public.bolsa_parcelas (bolsista_id, projeto_id, numero, valor)
      VALUES (p_bolsista_id, v_b.projeto_id, v_numero, v_b.valor_mensal);
      v_criadas := v_criadas + 1;
    END IF;
    v_numero := v_numero + 1;
  END LOOP;

  PERFORM public.bolsa_checar_orcamento(v_b.projeto_id, v_orcamento, v_total_antes);
  RETURN v_criadas;
END;
$$;

-- Cancela uma parcela prevista ou liberada: o valor volta ao saldo do projeto.
CREATE OR REPLACE FUNCTION public.bolsa_cancelar_parcela(p_parcela_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p public.bolsa_parcelas%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.bolsa_parcelas WHERE id = p_parcela_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_p.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto cancela parcelas.' USING ERRCODE = '42501';
  END IF;
  IF v_p.situacao NOT IN ('prevista', 'liberada') THEN
    RAISE EXCEPTION 'Só parcela prevista ou liberada pode ser cancelada.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.bolsa_parcelas SET situacao = 'cancelada' WHERE id = p_parcela_id;
  INSERT INTO public.bolsa_eventos (projeto_id, tipo, autor, detalhes)
  VALUES (v_p.projeto_id, 'parcela_cancelada', (SELECT auth.uid()),
    jsonb_build_object('parcela_id', p_parcela_id, 'numero', v_p.numero, 'valor', v_p.valor));
END;
$$;

REVOKE ALL ON FUNCTION public.bolsa_abrir_competencia(uuid, integer, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bolsa_abrir_competencia(uuid, integer, date) TO authenticated;
