-- Preferencias pessoais da extensao SIAGES guardadas na conta do usuario:
-- - preferences: modelos de despacho de liquidacao (despachoModelos/despachoDocumentos),
--   atalhos de encaminhamento/upload/documento, grupos e blocos ocultos do resumo.
-- - custom_despacho_models: modelos personalizados extras de despacho de liquidacao.
-- - deduction_patterns: padroes aprendidos de deducoes/retencoes SIAFI por credor/campus.
-- Uma linha por usuario (tenant_id = auth.uid()), isolada estritamente via RLS.
CREATE TABLE public.extension_user_preferences (
  tenant_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(preferences) = 'object' AND octet_length(preferences::text) <= 131072),
  custom_despacho_models jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(custom_despacho_models) = 'array' AND octet_length(custom_despacho_models::text) <= 131072),
  deduction_patterns jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(deduction_patterns) = 'object' AND octet_length(deduction_patterns::text) <= 131072),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.extension_user_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY extension_user_preferences_select ON public.extension_user_preferences
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT auth.uid()));

CREATE POLICY extension_user_preferences_insert ON public.extension_user_preferences
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT auth.uid()));

CREATE POLICY extension_user_preferences_update ON public.extension_user_preferences
  FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT auth.uid()))
  WITH CHECK (tenant_id = (SELECT auth.uid()));

CREATE POLICY extension_user_preferences_delete ON public.extension_user_preferences
  FOR DELETE TO authenticated
  USING (tenant_id = (SELECT auth.uid()));

REVOKE ALL ON public.extension_user_preferences FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extension_user_preferences TO authenticated;
GRANT ALL ON public.extension_user_preferences TO service_role;

CREATE FUNCTION public.stamp_extension_user_preferences()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = clock_timestamp();
  RETURN NEW;
END $$;

CREATE TRIGGER extension_user_preferences_stamp
  BEFORE INSERT OR UPDATE ON public.extension_user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.stamp_extension_user_preferences();
