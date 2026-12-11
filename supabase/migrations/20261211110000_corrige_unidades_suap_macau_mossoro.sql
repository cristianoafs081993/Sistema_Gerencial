-- As unidades do SUAP 15 (DG/MC, Macau) e 23 (DG/MO, Mossoró) estavam com as UGs trocadas
-- (src/lib/suapPlanUnits.ts e suap_rd_units). O planejado de Macau aparecia em Mossoró e vice-versa:
-- no painel, Mossoró ficava com 129% descentralizado e Macau com 72%. Conferido em 11/12/2026: o
-- planejado gravado em 158365 bate centavo a centavo com o saldo da conta contábil de Macau (158375).
-- A funcao suap_unidade_consolidada_do_campus (usada por atividades_plano_vigente) recebe o mesmo acerto.
-- Troca as UGs numa única instrução por tabela, para não colidir com chaves únicas.
UPDATE public.suap_rd_units
   SET campus_uasg = CASE suap_unit_code WHEN '15' THEN '158375' ELSE '158365' END
 WHERE suap_unit_code IN ('15', '23');

UPDATE public.atividades
   SET campus_uasg = CASE suap_unit_code WHEN '15' THEN '158375' ELSE '158365' END
 WHERE suap_unit_code IN ('15', '23');

UPDATE public.suap_plan_activity_snapshots
   SET campus_uasg = CASE suap_unit_code WHEN '15' THEN '158375' ELSE '158365' END
 WHERE suap_unit_code IN ('15', '23');

UPDATE public.suap_plan_sync_runs
   SET campus_uasg = CASE suap_unit_code WHEN '15' THEN '158375' ELSE '158365' END
 WHERE suap_unit_code IN ('15', '23');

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
    WHEN '158365' THEN '23'
    WHEN '158374' THEN '16'
    WHEN '154838' THEN '17'
    WHEN '154839' THEN '18'
    WHEN '158366' THEN '19'
    WHEN '158367' THEN '20'
    WHEN '158887' THEN '21'
    WHEN '154840' THEN '22'
    WHEN '158375' THEN '15'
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
