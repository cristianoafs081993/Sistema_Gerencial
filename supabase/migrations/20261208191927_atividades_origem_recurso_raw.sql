-- Guarda na atividade a origem de recurso completa do Plano 8 do SUAP (ex.: AD.20RL.231796.3).
-- O último segmento é o GND (3 = custeio, 4 = capital/investimento), que o painel da PROAD usa
-- para separar o que falta descentralizar por campus e PTRES em custeio e capital.

ALTER TABLE public.atividades ADD COLUMN IF NOT EXISTS origem_recurso_raw text;

COMMENT ON COLUMN public.atividades.origem_recurso_raw IS
  'Origem de recurso como aparece no Plano 8 do SUAP (ex.: AD.20RL.231796.3); o último segmento é o GND.';

-- Preenche as atividades já sincronizadas a partir do último snapshot aplicado.
UPDATE public.atividades activity
SET origem_recurso_raw = snapshot.origem_recurso_raw
FROM public.suap_plan_activity_snapshots snapshot
WHERE snapshot.run_id = activity.sync_last_seen_run_id
  AND snapshot.suap_plan_id = activity.suap_plan_id
  AND snapshot.suap_unit_code = activity.suap_unit_code
  AND snapshot.suap_activity_id = activity.suap_activity_id
  AND activity.origem_recurso_raw IS DISTINCT FROM snapshot.origem_recurso_raw;

CREATE OR REPLACE FUNCTION public.apply_suap_plan_snapshot(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run public.suap_plan_sync_runs%ROWTYPE;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_archived integer := 0;
  v_legacy_archived integer := 0;
BEGIN
  SELECT * INTO v_run
  FROM public.suap_plan_sync_runs
  WHERE id = p_run_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUAP sync run not found.';
  END IF;

  IF v_run.status NOT IN ('running', 'preview') THEN
    RAISE EXCEPTION 'SUAP sync run is not running or awaiting preview.';
  END IF;

  SELECT count(*) INTO v_inserted
  FROM public.suap_plan_activity_snapshots snapshot
  WHERE snapshot.run_id = p_run_id
    AND NOT EXISTS (
      SELECT 1 FROM public.atividades activity
      WHERE activity.org_id = v_run.org_id
        AND activity.suap_plan_id = snapshot.suap_plan_id
        AND activity.suap_unit_code = snapshot.suap_unit_code
        AND activity.suap_activity_id = snapshot.suap_activity_id
    );

  SELECT count(*) INTO v_updated
  FROM public.suap_plan_activity_snapshots snapshot
  JOIN public.atividades activity
    ON activity.org_id = v_run.org_id
   AND activity.suap_plan_id = snapshot.suap_plan_id
   AND activity.suap_unit_code = snapshot.suap_unit_code
   AND activity.suap_activity_id = snapshot.suap_activity_id
  WHERE snapshot.run_id = p_run_id;

  INSERT INTO public.atividades (
    org_id, campus_uasg, dimensao, componente_funcional, tipo_atividade, atividade, descricao,
    valor_total, saldo_disponivel, origem_recurso, origem_recurso_raw, natureza_despesa, plano_interno, processo,
    sync_source, suap_plan_id, suap_unit_code, suap_activity_id, sync_active, sync_last_seen_run_id,
    dimensao_id, created_at, updated_at
  )
  SELECT
    snapshot.org_id,
    snapshot.campus_uasg,
    snapshot.dimensao,
    snapshot.componente_funcional,
    'campus',
    snapshot.atividade,
    snapshot.atividade,
    snapshot.valor_total,
    snapshot.saldo_disponivel,
    snapshot.origem_recurso,
    snapshot.origem_recurso_raw,
    '',
    snapshot.plano_interno,
    '',
    'suap_plan_8',
    snapshot.suap_plan_id,
    snapshot.suap_unit_code,
    snapshot.suap_activity_id,
    true,
    p_run_id,
    dimensao.id,
    now(),
    now()
  FROM public.suap_plan_activity_snapshots snapshot
  LEFT JOIN public.dimensoes dimensao ON dimensao.codigo = split_part(snapshot.dimensao, ' - ', 1)
  WHERE snapshot.run_id = p_run_id
  ON CONFLICT (org_id, suap_plan_id, suap_unit_code, suap_activity_id) DO UPDATE SET
    campus_uasg = EXCLUDED.campus_uasg,
    dimensao = EXCLUDED.dimensao,
    dimensao_id = EXCLUDED.dimensao_id,
    componente_funcional = EXCLUDED.componente_funcional,
    tipo_atividade = EXCLUDED.tipo_atividade,
    atividade = EXCLUDED.atividade,
    descricao = EXCLUDED.descricao,
    valor_total = EXCLUDED.valor_total,
    saldo_disponivel = EXCLUDED.saldo_disponivel,
    origem_recurso = EXCLUDED.origem_recurso,
    origem_recurso_raw = EXCLUDED.origem_recurso_raw,
    natureza_despesa = EXCLUDED.natureza_despesa,
    plano_interno = EXCLUDED.plano_interno,
    processo = EXCLUDED.processo,
    sync_source = EXCLUDED.sync_source,
    sync_active = true,
    sync_last_seen_run_id = EXCLUDED.sync_last_seen_run_id,
    updated_at = now();

  UPDATE public.atividades activity
  SET sync_active = false, updated_at = now()
  WHERE activity.org_id = v_run.org_id
    AND activity.campus_uasg = v_run.campus_uasg
    AND activity.sync_source = 'suap_plan_8'
    AND activity.suap_plan_id = v_run.plan_id
    AND activity.suap_unit_code = v_run.suap_unit_code
    AND activity.tipo_atividade = v_run.scope
    AND activity.sync_active
    AND NOT EXISTS (
      SELECT 1
      FROM public.suap_plan_activity_snapshots snapshot
      WHERE snapshot.run_id = p_run_id
        AND snapshot.suap_plan_id = activity.suap_plan_id
        AND snapshot.suap_unit_code = activity.suap_unit_code
        AND snapshot.suap_activity_id = activity.suap_activity_id
    );

  GET DIAGNOSTICS v_archived = ROW_COUNT;

  UPDATE public.atividades legacy
  SET sync_active = false, updated_at = now()
  WHERE legacy.org_id = v_run.org_id
    AND legacy.campus_uasg = v_run.campus_uasg
    AND legacy.tipo_atividade = v_run.scope
    AND legacy.sync_active
    AND legacy.suap_activity_id IS NULL
    AND COALESCE(legacy.sync_source, '') <> 'suap_plan_8'
    AND EXISTS (
      SELECT 1
      FROM public.suap_plan_activity_snapshots snapshot
      WHERE snapshot.run_id = p_run_id
        AND lower(trim(snapshot.dimensao)) = lower(trim(legacy.dimensao))
        AND lower(trim(snapshot.atividade)) = lower(trim(legacy.atividade))
    );

  GET DIAGNOSTICS v_legacy_archived = ROW_COUNT;
  v_archived := v_archived + v_legacy_archived;

  UPDATE public.suap_plan_sync_runs
  SET status = 'success', mode = 'apply', finished_at = now(),
      source_count = (SELECT count(*) FROM public.suap_plan_activity_snapshots WHERE run_id = p_run_id),
      inserted_count = v_inserted, updated_count = v_updated, archived_count = v_archived
  WHERE id = p_run_id;

  RETURN jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'archived', v_archived);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_suap_plan_snapshot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_suap_plan_snapshot(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.apply_suap_plan_snapshot(uuid) FROM anon, authenticated;
