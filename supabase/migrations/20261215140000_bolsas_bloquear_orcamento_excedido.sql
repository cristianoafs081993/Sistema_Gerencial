-- As parcelas de um projeto não podem passar do orçamento.
-- Refazer as parcelas de um bolsista falha se o total do projeto passar do orçamento e tiver aumentado
-- (projeto que já estava estourado pode reduzir parcelas). O orçamento não pode cair abaixo das parcelas.

CREATE OR REPLACE FUNCTION public.bolsa_checar_orcamento(p_projeto_id uuid, p_orcamento numeric, p_total_antes numeric)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_total numeric(14, 2);
BEGIN
  SELECT coalesce(sum(valor), 0) INTO v_total
  FROM public.bolsa_parcelas WHERE projeto_id = p_projeto_id AND situacao <> 'cancelada';
  IF v_total > p_orcamento AND v_total > p_total_antes THEN
    RAISE EXCEPTION 'As parcelas passariam o orçamento do projeto em R$ %. Reduza o valor ou a quantidade de bolsas.',
      replace(to_char(v_total - p_orcamento, 'FM999G999G990D00'), ',', '.')
      USING ERRCODE = '23514';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.bolsa_checar_orcamento(uuid, numeric, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bolsa_gerar_parcelas(p_bolsista_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b public.bolsa_bolsistas%ROWTYPE;
  v_i integer;
  v_ano integer;
  v_mes integer;
  v_numero integer;
  v_ocupadas integer;
  v_criadas integer := 0;
  v_orcamento numeric(14, 2);
  v_total_antes numeric(14, 2);
  v_total_depois numeric(14, 2);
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

  IF NOT v_b.recebe_bolsa OR v_b.situacao <> 'ativo' OR v_b.numero_parcelas = 0 OR v_b.inicio_ano IS NULL OR v_b.inicio_mes IS NULL THEN
    RETURN 0;  -- só remove parcelas: nunca passa do orçamento.
  END IF;

  SELECT count(*) INTO v_ocupadas
  FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND situacao <> 'cancelada';
  SELECT coalesce(max(numero), 0) INTO v_numero FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id;

  v_i := 0;
  WHILE v_ocupadas + v_criadas < v_b.numero_parcelas AND v_i < 120 LOOP
    v_ano := v_b.inicio_ano + ((v_b.inicio_mes - 1 + v_i) / 12);
    v_mes := ((v_b.inicio_mes - 1 + v_i) % 12) + 1;
    IF NOT EXISTS (
      SELECT 1 FROM public.bolsa_parcelas
      WHERE bolsista_id = p_bolsista_id AND ano = v_ano AND mes = v_mes AND situacao <> 'cancelada'
    ) THEN
      v_numero := v_numero + 1;
      INSERT INTO public.bolsa_parcelas (bolsista_id, projeto_id, numero, ano, mes, valor)
      VALUES (p_bolsista_id, v_b.projeto_id, v_numero, v_ano, v_mes, v_b.valor_mensal);
      v_criadas := v_criadas + 1;
    END IF;
    v_i := v_i + 1;
  END LOOP;

  PERFORM public.bolsa_checar_orcamento(v_b.projeto_id, v_orcamento, v_total_antes);
  RETURN v_criadas;
END;
$$;

CREATE OR REPLACE FUNCTION public.bolsa_projetos_orcamento_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_previsto numeric(14, 2);
BEGIN
  IF NEW.orcamento_total >= OLD.orcamento_total THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(sum(valor), 0) INTO v_previsto
  FROM public.bolsa_parcelas WHERE projeto_id = NEW.id AND situacao <> 'cancelada';
  IF NEW.orcamento_total < v_previsto THEN
    RAISE EXCEPTION 'O orçamento não pode ficar abaixo das parcelas já previstas do projeto.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bolsa_projetos_orcamento_guard ON public.bolsa_projetos;
CREATE TRIGGER bolsa_projetos_orcamento_guard
  BEFORE UPDATE OF orcamento_total ON public.bolsa_projetos
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_projetos_orcamento_guard();
