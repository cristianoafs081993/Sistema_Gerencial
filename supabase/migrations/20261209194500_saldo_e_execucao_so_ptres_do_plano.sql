-- Leva para as funções do painel da PROAD (migration 20261209145135) a regra do #136: o descentralizado
-- só considera notas de crédito e saldos de conta de PTRES do plano do campus. TED e outras fontes
-- externas continuam nas listas, mas não compõem o velocímetro nem a matriz a descentralizar.
-- Espelha buildSaldoADescentralizar e buildExecucaoPorCampus (src/services).

-- Planejado menos descentralizado por campus, PTRES e plano interno (o painel soma os PIs de cada
-- PTRES). Fica de fora a folha (PTRES que só aparece em atividades da DIGPE, unidade '6') e o
-- PTRES 230446, e só entram notas e saldos de conta dos PTRES que o campus planejou (#136). Descentralizado: saldo da conta quando o campus tem conta importada (rateado entre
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
  -- Só os PTRES que o campus planejou: notas e saldos de TED e de outras fontes externas não entram.
  ptres_plano AS (
    SELECT DISTINCT campus_uasg, ptres FROM planejado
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
      AND EXISTS (
        SELECT 1 FROM ptres_plano p
        WHERE p.campus_uasg = d.campus_uasg AND p.ptres = btrim(coalesce(d.origem_recurso, ''))
      )
  ),
  contas AS (
    SELECT c.campus_uasg, btrim(coalesce(c.ptres, '')) AS ptres, coalesce(c.valor, 0) AS valor
    FROM public.descentralizacoes_conta_saldos c
    WHERE coalesce(c.campus_uasg, '') <> ''
      AND btrim(coalesce(c.ptres, '')) <> '230446'
      AND EXISTS (
        SELECT 1 FROM ptres_plano p
        WHERE p.campus_uasg = c.campus_uasg AND p.ptres = btrim(coalesce(c.ptres, ''))
      )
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
-- Descentralizado: saldo das contas quando importado, senão a soma das notas (sem o PTRES 230446 e só
-- dos PTRES do plano do campus, #136).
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
  -- Descentralizado só dos PTRES do plano do campus (TED e outras fontes externas ficam de fora);
  -- campus sem atividades conta tudo, como no empenhado.
  notas AS (
    SELECT d.campus_uasg, sum(coalesce(d.valor, 0)) AS valor
    FROM public.descentralizacoes d
    WHERE coalesce(d.campus_uasg, '') <> '' AND btrim(coalesce(d.origem_recurso, '')) <> '230446'
      AND (
        NOT EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = d.campus_uasg)
        OR EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = d.campus_uasg AND p.origem = btrim(coalesce(d.origem_recurso, '')))
      )
    GROUP BY 1
  ),
  contas AS (
    SELECT c.campus_uasg, sum(coalesce(c.valor, 0)) AS valor
    FROM public.descentralizacoes_conta_saldos c
    WHERE coalesce(c.campus_uasg, '') <> '' AND btrim(coalesce(c.ptres, '')) <> '230446'
      AND (
        NOT EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = c.campus_uasg)
        OR EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg = c.campus_uasg AND p.origem = btrim(coalesce(c.ptres, '')))
      )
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
