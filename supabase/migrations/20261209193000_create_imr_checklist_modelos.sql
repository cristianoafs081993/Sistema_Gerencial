-- IMR: modelos de checklist reutilizáveis por campus.
-- Cada contrato recebe uma CÓPIA dos itens do modelo escolhido (imr_contrato_itens_padrao);
-- alterar o modelo depois não altera contratos nem medições existentes.

CREATE TABLE IF NOT EXISTS public.imr_checklist_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  nome text NOT NULL CHECK (btrim(nome) <> '' AND length(nome) <= 120),
  padrao boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_checklist_modelos_org_campus_idx
  ON public.imr_checklist_modelos (org_id, campus_uasg, nome);

-- No máximo um modelo padrão por campus.
CREATE UNIQUE INDEX IF NOT EXISTS imr_checklist_modelos_um_padrao_uidx
  ON public.imr_checklist_modelos (org_id, campus_uasg)
  WHERE padrao;

DROP TRIGGER IF EXISTS trg_imr_checklist_modelos_updated_at ON public.imr_checklist_modelos;
CREATE TRIGGER trg_imr_checklist_modelos_updated_at
  BEFORE UPDATE ON public.imr_checklist_modelos
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.imr_checklist_modelo_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_id uuid NOT NULL REFERENCES public.imr_checklist_modelos(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  titulo text NOT NULL CHECK (btrim(titulo) <> '' AND length(titulo) <= 200),
  anexar_no_suap boolean NOT NULL DEFAULT true,
  suap_tipo_conferencia text NOT NULL DEFAULT 'Cópia Simples' CHECK (length(suap_tipo_conferencia) <= 120),
  suap_tipo_documento text NOT NULL DEFAULT 'Documentação Complementar' CHECK (length(suap_tipo_documento) <= 120),
  suap_assunto_template text NOT NULL DEFAULT '{documento} - {competencia}' CHECK (length(suap_assunto_template) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_checklist_modelo_itens_modelo_order_idx
  ON public.imr_checklist_modelo_itens (modelo_id, sort_order);

DROP TRIGGER IF EXISTS trg_imr_checklist_modelo_itens_updated_at ON public.imr_checklist_modelo_itens;
CREATE TRIGGER trg_imr_checklist_modelo_itens_updated_at
  BEFORE UPDATE ON public.imr_checklist_modelo_itens
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

ALTER TABLE public.imr_checklist_modelos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_checklist_modelo_itens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.imr_checklist_modelos FROM anon;
REVOKE ALL ON public.imr_checklist_modelo_itens FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_checklist_modelos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_checklist_modelo_itens TO authenticated;
GRANT ALL ON public.imr_checklist_modelos TO service_role;
GRANT ALL ON public.imr_checklist_modelo_itens TO service_role;

DROP POLICY IF EXISTS imr_checklist_modelos_access ON public.imr_checklist_modelos;
CREATE POLICY imr_checklist_modelos_access
  ON public.imr_checklist_modelos FOR ALL TO authenticated
  USING (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND public.can_manage_imr_documentacao()
    )
  )
  WITH CHECK (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND public.can_manage_imr_documentacao()
    )
  );

DROP POLICY IF EXISTS imr_checklist_modelo_itens_access ON public.imr_checklist_modelo_itens;
CREATE POLICY imr_checklist_modelo_itens_access
  ON public.imr_checklist_modelo_itens FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.imr_checklist_modelos m
      WHERE m.id = imr_checklist_modelo_itens.modelo_id
        AND (
          public.is_superadmin_jwt()
          OR (
            m.org_id = public.current_user_org_id()
            AND m.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.imr_checklist_modelos m
      WHERE m.id = imr_checklist_modelo_itens.modelo_id
        AND (
          public.is_superadmin_jwt()
          OR (
            m.org_id = public.current_user_org_id()
            AND m.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  );
