-- Tabela de acompanhamento manual de IRPs por campus (ex.: IRPs gerenciadas por orgaos externos fora do IFRN)
CREATE TABLE IF NOT EXISTS public.irp_acompanhamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL REFERENCES public.licitacoes_pncp_uasgs(codigo_uasg),
  uasg_gerenciadora text NOT NULL,
  ano_irp integer NOT NULL,
  sequencial_irp integer NOT NULL,
  numero_irp text,
  nome_uasg_gerenciadora text,
  titulo text,
  observacao text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT irp_acompanhamentos_uasg_check CHECK (uasg_gerenciadora ~ '^[0-9]{6}$'),
  CONSTRAINT irp_acompanhamentos_ano_check CHECK (ano_irp >= 2000 AND ano_irp <= 2100),
  CONSTRAINT irp_acompanhamentos_seq_check CHECK (sequencial_irp > 0),
  CONSTRAINT irp_acompanhamentos_unique UNIQUE (org_id, campus_uasg, uasg_gerenciadora, ano_irp, sequencial_irp)
);

CREATE INDEX IF NOT EXISTS idx_irp_acompanhamentos_org_campus
  ON public.irp_acompanhamentos (org_id, campus_uasg, created_at DESC);

DROP TRIGGER IF EXISTS trg_update_irp_acompanhamentos_updated_at ON public.irp_acompanhamentos;
CREATE TRIGGER trg_update_irp_acompanhamentos_updated_at
  BEFORE UPDATE ON public.irp_acompanhamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.irp_acompanhamentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS irp_acompanhamentos_org_select ON public.irp_acompanhamentos;
CREATE POLICY irp_acompanhamentos_org_select
  ON public.irp_acompanhamentos
  FOR SELECT
  TO authenticated
  USING (org_id = public.current_user_org_id());

DROP POLICY IF EXISTS irp_acompanhamentos_org_insert ON public.irp_acompanhamentos;
CREATE POLICY irp_acompanhamentos_org_insert
  ON public.irp_acompanhamentos
  FOR INSERT
  TO authenticated
  WITH CHECK (org_id = public.current_user_org_id());

DROP POLICY IF EXISTS irp_acompanhamentos_org_update ON public.irp_acompanhamentos;
CREATE POLICY irp_acompanhamentos_org_update
  ON public.irp_acompanhamentos
  FOR UPDATE
  TO authenticated
  USING (org_id = public.current_user_org_id())
  WITH CHECK (org_id = public.current_user_org_id());

DROP POLICY IF EXISTS irp_acompanhamentos_org_delete ON public.irp_acompanhamentos;
CREATE POLICY irp_acompanhamentos_org_delete
  ON public.irp_acompanhamentos
  FOR DELETE
  TO authenticated
  USING (org_id = public.current_user_org_id());
