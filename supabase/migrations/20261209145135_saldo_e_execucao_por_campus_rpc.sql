-- "Execução por campus" e "A descentralizar por campus e PTRES" (painel da PROAD) baixavam
-- atividades, empenhos, descentralizações e saldos de conta inteiros para o navegador (12 mil
-- linhas) e calculavam lá. Estas funções fazem o mesmo cálculo no banco e devolvem só o agregado
-- (algumas centenas de linhas). SECURITY INVOKER: a RLS das tabelas continua valendo como na
-- leitura direta (quem não enxerga um campus não o recebe aqui).
--
-- As regras espelham o TypeScript que elas substituem; mudou lá, mude aqui:
--   suap_unidade_consolidada_do_campus  -> src/lib/suapPlanUnits.ts (getConsolidatedSuapPlanUnitsForCampus)
--   atividades_plano_vigente            -> src/services/atividades.ts (filterAtividadeRowsForRead com ALL_SUAP_PLAN_UNITS)
--   normalizar_empenho_numero           -> src/services/transparencia.ts (normalizeEmpenhoNumero)
--   saldo_a_descentralizar_por_pi       -> src/services/saldoADescentralizar.ts (buildSaldoADescentralizar)
--   execucao_por_campus                 -> src/services/execucaoPorCampus.ts (buildExecucaoPorCampus)

-- Unidade SUAP que compõe o planejado consolidado de cada UG: a unidade principal do campus
-- (a de menor código entre as unidades "campus" da UG) e, na Reitoria, só a PROAD ('5').
CREATE OR REPLACE FUNCTION public.suap_unidade_consolidada_do_campus(p_campus text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT CASE btrim(coalesce(p_campus, ''))
    WHEN '158155' THEN '5'
    WHEN '158371' THEN '13'
    WHEN '158370' THEN '14'
    WHEN '158365' THEN '15'
    WHEN '158374' THEN '16'
    WHEN '154838' THEN '17'
    WHEN '154839' THEN '18'
    WHEN '158366' THEN '19'
    WHEN '158367' THEN '20'
    WHEN '158887' THEN '21'
    WHEN '154840' THEN '22'
    WHEN '158375' THEN '23'
    WHEN '158373' THEN '24'
    WHEN '154582' THEN '26'
    WHEN '158372' THEN '27'
    WHEN '152756' THEN '28'
    WHEN '158882' THEN '29'
    WHEN '152711' THEN '30'
    WHEN '152757' THEN '31'
    WHEN '158368' THEN '32'
    WHEN '158369' THEN '33'
    WHEN '158897' THEN '42'
    WHEN '158896' THEN '43'
    WHEN '158898' THEN '44'
    ELSE NULL
  END
$$;

-- Código do plano interno: a atividade guarda "L20RLP23AEN - DIAE-Ações ... - Ação 20RL.231796.3"
-- e a nota de crédito só "L20RLP23AEN". Vazio vira "Sem PI".
CREATE OR REPLACE FUNCTION public.plano_interno_codigo(p_plano_interno text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT coalesce(nullif(substring(btrim(coalesce(p_plano_interno, '')) FROM '^\S+'), ''), 'Sem PI')
$$;

CREATE OR REPLACE FUNCTION public.normalizar_empenho_numero(p_numero text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT coalesce(substring(n FROM '(\d{4}NE\d{6})$'), n)
  FROM (SELECT regexp_replace(upper(coalesce(p_numero, '')), '[^0-9A-Z]', '', 'g') AS n) AS s
$$;

-- Atividades que valem hoje: não arquivadas e, quando vindas do Plano 8 do SUAP, só da unidade
-- consolidada da UG (Jucurutu e o Polo compartilham 158366 mas têm plano próprio).
CREATE OR REPLACE FUNCTION public.atividades_plano_vigente()
RETURNS TABLE (
  campus_uasg text,
  suap_unit_code text,
  origem_recurso text,
  origem_recurso_raw text,
  plano_interno text,
  valor_total numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT a.campus_uasg, a.suap_unit_code, a.origem_recurso, a.origem_recurso_raw, a.plano_interno,
         coalesce(a.valor_total, 0)
  FROM public.atividades a
  WHERE a.sync_active IS DISTINCT FROM false
    AND (
      a.sync_source IS DISTINCT FROM 'suap_plan_8'
      OR coalesce(nullif(a.suap_unit_code, ''), '19') = public.suap_unidade_consolidada_do_campus(a.campus_uasg)
    )
$$;

-- Planejado menos descentralizado por campus, PTRES e plano interno (o painel soma os PIs de cada
-- PTRES). Fica de fora a folha (PTRES que só aparece em atividades da DIGPE, unidade '6') e o
-- PTRES 230446. Descentralizado: saldo da conta quando o campus tem conta importada (rateado entre
-- os PIs pelo peso das notas de crédito; sem nota, vai para "Sem PI"), senão a soma das notas.
-- Custeio/capital: GND da origem do SUAP no planejado e da natureza da nota no descentralizado;
-- o valor descentralizado é repartido pelo peso das notas do PI (ou do planejado do PI).
CREATE OR REPLACE FUNCTION public.saldo_a_descentralizar_por_pi()
RETURNS TABLE (
  campus_uasg text,
  ptres text,
  plano_interno text,
  planejado_total numeric,
  planejado_custeio numeric,
  planejado_capital numeric,
  descentralizado_total numeric,
  descentralizado_custeio numeric,
  descentralizado_capital numeric,
  sem_descentralizacao boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH atv AS (
    SELECT * FROM public.atividades_plano_vigente()
  ),
  pessoal AS (
    SELECT btrim(origem_recurso) AS ptres
    FROM atv
    WHERE btrim(coalesce(origem_recurso, '')) <> ''
    GROUP BY 1
    HAVING count(DISTINCT coalesce(suap_unit_code, '')) = 1 AND min(coalesce(suap_unit_code, '')) = '6'
  ),
  planejado AS (
    SELECT a.campus_uasg,
           btrim(a.origem_recurso) AS ptres,
           public.plano_interno_codigo(a.plano_interno) AS pi,
           sum(a.valor_total) AS total,
           coalesce(sum(a.valor_total) FILTER (WHERE substring(btrim(coalesce(a.origem_recurso_raw, '')) FROM '\.(\d)$') = '3'), 0) AS custeio,
           coalesce(sum(a.valor_total) FILTER (WHERE substring(btrim(coalesce(a.origem_recurso_raw, '')) FROM '\.(\d)$') = '4'), 0) AS capital
    FROM atv a
    WHERE coalesce(a.campus_uasg, '') <> ''
      AND btrim(coalesce(a.origem_recurso, '')) <> ''
      AND btrim(a.origem_recurso) <> '230446'
      AND btrim(a.origem_recurso) NOT IN (SELECT ptres FROM pessoal)
    GROUP BY 1, 2, 3
  ),
  notas AS (
    SELECT d.campus_uasg,
           btrim(coalesce(d.origem_recurso, '')) AS origem,
           public.plano_interno_codigo(d.plano_interno) AS pi,
           coalesce(d.valor, 0) AS valor,
           substring(btrim(coalesce(d.natureza_despesa, '')) FROM '^[34]') AS gnd
    FROM public.descentralizacoes d
    WHERE coalesce(d.campus_uasg, '') <> ''
      AND btrim(coalesce(d.origem_recurso, '')) <> '230446'
  ),
  contas AS (
    SELECT c.campus_uasg, btrim(coalesce(c.ptres, '')) AS ptres, coalesce(c.valor, 0) AS valor
    FROM public.descentralizacoes_conta_saldos c
    WHERE coalesce(c.campus_uasg, '') <> ''
      AND btrim(coalesce(c.ptres, '')) <> '230446'
  ),
  campi_com_conta AS (
    SELECT DISTINCT campus_uasg FROM contas
  ),
  campi_com_dados AS (
    SELECT campus_uasg FROM notas UNION SELECT campus_uasg FROM contas
  ),
  -- Notas por PI (só as com PTRES), base do rateio do saldo da conta.
  notas_pi AS (
    SELECT campus_uasg, origem, pi, sum(valor) AS peso
    FROM notas
    WHERE origem <> ''
    GROUP BY 1, 2, 3
  ),
  notas_ptres AS (
    SELECT campus_uasg, origem, sum(abs(peso)) AS peso_total
    FROM notas_pi
    GROUP BY 1, 2
  ),
  saldo_conta AS (
    SELECT campus_uasg, ptres, sum(valor) AS saldo
    FROM contas
    GROUP BY 1, 2
  ),
  descentralizado_conta AS (
    SELECT s.campus_uasg, s.ptres, 'Sem PI'::text AS pi, s.saldo AS valor
    FROM saldo_conta s
    LEFT JOIN notas_ptres t ON t.campus_uasg = s.campus_uasg AND t.origem = s.ptres
    WHERE coalesce(t.peso_total, 0) <= 0
    UNION ALL
    SELECT s.campus_uasg, s.ptres, n.pi, s.saldo * abs(n.peso) / t.peso_total
    FROM saldo_conta s
    JOIN notas_ptres t ON t.campus_uasg = s.campus_uasg AND t.origem = s.ptres AND t.peso_total > 0
    JOIN notas_pi n ON n.campus_uasg = s.campus_uasg AND n.origem = s.ptres
  ),
  descentralizado_notas AS (
    SELECT n.campus_uasg, coalesce(nullif(n.origem, ''), 'Sem Origem') AS ptres, n.pi, sum(n.valor) AS valor
    FROM notas n
    WHERE n.campus_uasg NOT IN (SELECT campus_uasg FROM campi_com_conta)
    GROUP BY 1, 2, 3
  ),
  descentralizado AS (
    SELECT campus_uasg, ptres, pi, sum(valor) AS valor
    FROM (
      SELECT * FROM descentralizado_conta
      UNION ALL
      SELECT * FROM descentralizado_notas
    ) u
    WHERE ptres <> '' AND ptres <> '230446' AND ptres NOT IN (SELECT ptres FROM pessoal)
    GROUP BY 1, 2, 3
  ),
  pesos AS (
    SELECT campus_uasg, origem AS ptres, pi,
           sum(valor) FILTER (WHERE gnd = '3') AS custeio,
           sum(valor) FILTER (WHERE gnd = '4') AS capital
    FROM notas
    WHERE gnd IS NOT NULL
    GROUP BY 1, 2, 3
  ),
  chaves AS (
    SELECT campus_uasg, ptres, pi FROM planejado
    UNION
    SELECT campus_uasg, ptres, pi FROM descentralizado
  ),
  celulas AS (
    SELECT k.campus_uasg, k.ptres, k.pi,
           coalesce(p.total, 0) AS planejado_total,
           coalesce(p.custeio, 0) AS planejado_custeio,
           coalesce(p.capital, 0) AS planejado_capital,
           coalesce(d.valor, 0) AS descentralizado_total,
           -- Peso do custeio/capital: notas do PI com GND válido; sem elas, o planejado do PI.
           CASE WHEN w.campus_uasg IS NOT NULL THEN coalesce(w.custeio, 0) ELSE coalesce(p.custeio, 0) END AS peso_custeio,
           CASE WHEN w.campus_uasg IS NOT NULL THEN coalesce(w.capital, 0) ELSE coalesce(p.capital, 0) END AS peso_capital
    FROM chaves k
    LEFT JOIN planejado p USING (campus_uasg, ptres, pi)
    LEFT JOIN descentralizado d USING (campus_uasg, ptres, pi)
    LEFT JOIN pesos w USING (campus_uasg, ptres, pi)
  )
  SELECT c.campus_uasg,
         c.ptres,
         c.pi AS plano_interno,
         c.planejado_total,
         c.planejado_custeio,
         c.planejado_capital,
         c.descentralizado_total,
         CASE WHEN abs(c.peso_custeio) + abs(c.peso_capital) > 0
              THEN c.descentralizado_total - c.descentralizado_total * abs(c.peso_capital) / (abs(c.peso_custeio) + abs(c.peso_capital))
              ELSE 0 END AS descentralizado_custeio,
         CASE WHEN abs(c.peso_custeio) + abs(c.peso_capital) > 0
              THEN c.descentralizado_total * abs(c.peso_capital) / (abs(c.peso_custeio) + abs(c.peso_capital))
              ELSE 0 END AS descentralizado_capital,
         c.campus_uasg NOT IN (SELECT campus_uasg FROM campi_com_dados) AS sem_descentralizacao
  FROM celulas c
$$;

-- Descentralizado, empenhado e liquidado por campus, como os velocímetros do painel de cada campus.
-- Descentralizado: saldo das contas quando importado, senão a soma das notas (sem o PTRES 230446).
-- Empenhado: NEs do exercício não canceladas, sem o PTRES 230446, só de PTRES do plano do campus
-- (campus sem atividades conta tudo) e sem folha (PTRES só da DIGPE ou natureza 31...).
-- Liquidado: documento hábil vinculado à NE, senão a coluna oficial do SIAFI, senão o liquidado local.
-- A Reitoria (158155) não entra: é quem descentraliza e não tem velocímetro.
CREATE OR REPLACE FUNCTION public.execucao_por_campus()
RETURNS TABLE (
  campus_uasg text,
  descentralizado numeric,
  empenhado numeric,
  liquidado numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH atv AS (
    SELECT * FROM public.atividades_plano_vigente() WHERE coalesce(campus_uasg, '') <> ''
  ),
  pessoal AS (
    SELECT campus_uasg, btrim(origem_recurso) AS origem
    FROM atv
    WHERE btrim(coalesce(origem_recurso, '')) <> ''
    GROUP BY 1, 2
    HAVING count(DISTINCT coalesce(suap_unit_code, '')) = 1 AND min(coalesce(suap_unit_code, '')) = '6'
  ),
  plano AS (
    SELECT DISTINCT campus_uasg, btrim(origem_recurso) AS origem
    FROM atv
    WHERE btrim(coalesce(origem_recurso, '')) <> ''
  ),
  dh AS (
    SELECT numero, sum(valor_original) AS valor
    FROM (
      SELECT DISTINCT ON (id, numero) id, numero, valor_original
      FROM (
        SELECT d.id, public.normalizar_empenho_numero(d.empenho_numero) AS numero, d.valor_original, d.data_emissao
        FROM public.documentos_habeis d
        WHERE d.empenho_numero IS NOT NULL
      ) x
      WHERE coalesce(id, '') <> '' AND numero <> '' AND data_emissao IS NOT NULL AND coalesce(valor_original, 0) > 0
      ORDER BY id, numero
    ) y
    GROUP BY numero
  ),
  emp AS (
    SELECT e.campus_uasg,
           coalesce(e.valor, 0) AS valor,
           CASE WHEN dh.numero IS NOT NULL THEN dh.valor
                WHEN e.valor_liquidado_oficial IS NOT NULL THEN e.valor_liquidado_oficial
                ELSE coalesce(e.valor_liquidado, 0) END AS liquidado,
           btrim(coalesce(e.origem_recurso, '')) AS origem,
           e.natureza_despesa
    FROM public.empenhos e
    LEFT JOIN dh ON dh.numero = public.normalizar_empenho_numero(e.numero)
    WHERE e.tipo = 'exercicio'
      AND coalesce(e.campus_uasg, '') <> ''
      AND e.status IS DISTINCT FROM 'cancelado'
      AND NOT (
        btrim(coalesce(e.origem_recurso, '')) <> ''
        AND (btrim(e.origem_recurso) ~ '\y230446\y' OR btrim(e.origem_recurso) LIKE '230446%')
      )
  ),
  empenhado AS (
    SELECT e.campus_uasg, sum(e.valor) AS empenhado, sum(e.liquidado) AS liquidado
    FROM emp e
    WHERE (
        NOT EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = e.campus_uasg)
        OR EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = e.campus_uasg AND p.origem = e.origem)
      )
      AND NOT EXISTS (SELECT 1 FROM pessoal f WHERE f.campus_uasg = e.campus_uasg AND f.origem = e.origem)
      AND coalesce(e.natureza_despesa, '') !~ '^\s*31'
    GROUP BY 1
  ),
  notas AS (
    SELECT campus_uasg, sum(coalesce(valor, 0)) AS valor
    FROM public.descentralizacoes
    WHERE coalesce(campus_uasg, '') <> '' AND btrim(coalesce(origem_recurso, '')) <> '230446'
    GROUP BY 1
  ),
  contas AS (
    SELECT campus_uasg, sum(coalesce(valor, 0)) AS valor
    FROM public.descentralizacoes_conta_saldos
    WHERE coalesce(campus_uasg, '') <> '' AND btrim(coalesce(ptres, '')) <> '230446'
    GROUP BY 1
  ),
  campi AS (
    SELECT campus_uasg FROM atv
    UNION SELECT campus_uasg FROM emp
    UNION SELECT campus_uasg FROM notas
    UNION SELECT campus_uasg FROM contas
  )
  SELECT c.campus_uasg,
         coalesce(ct.valor, n.valor, 0) AS descentralizado,
         coalesce(em.empenhado, 0) AS empenhado,
         coalesce(em.liquidado, 0) AS liquidado
  FROM campi c
  LEFT JOIN contas ct ON ct.campus_uasg = c.campus_uasg
  LEFT JOIN notas n ON n.campus_uasg = c.campus_uasg
  LEFT JOIN empenhado em ON em.campus_uasg = c.campus_uasg
  WHERE c.campus_uasg <> '158155'
$$;

-- Só quem está logado lê; as policies das tabelas decidem o que cada um enxerga.
REVOKE ALL ON FUNCTION public.atividades_plano_vigente() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.saldo_a_descentralizar_por_pi() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.execucao_por_campus() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atividades_plano_vigente() TO authenticated;
GRANT EXECUTE ON FUNCTION public.saldo_a_descentralizar_por_pi() TO authenticated;
GRANT EXECUTE ON FUNCTION public.execucao_por_campus() TO authenticated;
