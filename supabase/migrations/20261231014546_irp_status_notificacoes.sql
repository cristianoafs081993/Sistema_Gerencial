-- Rastreamento de situacao das IRPs acompanhadas e eventos de mudanca para a Central de Notificacoes
ALTER TABLE public.irp_acompanhamentos
  ADD COLUMN IF NOT EXISTS ultima_situacao text,
  ADD COLUMN IF NOT EXISTS ultima_data_conclusao date,
  ADD COLUMN IF NOT EXISTS ultima_verificacao_em timestamptz;

CREATE TABLE IF NOT EXISTS public.irp_status_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL REFERENCES public.licitacoes_pncp_uasgs(codigo_uasg),
  acompanhamento_id uuid REFERENCES public.irp_acompanhamentos(id) ON DELETE CASCADE,
  uasg_gerenciadora text NOT NULL,
  ano_irp integer NOT NULL,
  sequencial_irp integer NOT NULL,
  numero_irp text NOT NULL,
  nome_uasg_gerenciadora text,
  titulo text,
  situacao_anterior text,
  situacao_nova text NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT irp_status_eventos_uasg_check CHECK (uasg_gerenciadora ~ '^[0-9]{6}$'),
  CONSTRAINT irp_status_eventos_ano_check CHECK (ano_irp >= 2000 AND ano_irp <= 2100),
  CONSTRAINT irp_status_eventos_seq_check CHECK (sequencial_irp > 0)
);

CREATE INDEX IF NOT EXISTS idx_irp_status_eventos_org_campus_detected
  ON public.irp_status_eventos (org_id, campus_uasg, detected_at DESC);

ALTER TABLE public.irp_status_eventos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS irp_status_eventos_org_select ON public.irp_status_eventos;
CREATE POLICY irp_status_eventos_org_select
  ON public.irp_status_eventos
  FOR SELECT
  TO authenticated
  USING (org_id = public.current_user_org_id());

DROP POLICY IF EXISTS irp_status_eventos_org_insert ON public.irp_status_eventos;
CREATE POLICY irp_status_eventos_org_insert
  ON public.irp_status_eventos
  FOR INSERT
  TO authenticated
  WITH CHECK (org_id = public.current_user_org_id());

-- Agenda verificacao periodica a cada 30 minutos das IRPs acompanhadas
DO $$
DECLARE
  v_existing_jobid bigint;
BEGIN
  SELECT jobid INTO v_existing_jobid FROM cron.job WHERE jobname = 'monitor-irps-acompanhadas';
  IF v_existing_jobid IS NOT NULL THEN
    PERFORM cron.unschedule(v_existing_jobid);
  END IF;

  PERFORM cron.schedule(
    'monitor-irps-acompanhadas',
    '*/30 * * * *',
    $job$
    select net.http_post(
      url := 'https://mnqhwyrzhgykjlyyqodd.supabase.co/functions/v1/consultar-irps-compras',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"action": "verificar-acompanhadas", "source": "supabase-cron"}'::jsonb,
      timeout_milliseconds := 150000
    );
    $job$
  );
END $$;
