-- Fluxos da extensão (editor visual: etapas encadeadas e decisões) guardados na conta do SIAGES.
-- Mesmo molde de extension_snippets: uma linha por usuário, o estado inteiro em jsonb.
CREATE TABLE public.extension_flows (
  tenant_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  flows jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(flows) = 'object' AND octet_length(flows::text) <= 65536),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.extension_flows ENABLE ROW LEVEL SECURITY;
CREATE POLICY extension_flows_select ON public.extension_flows FOR SELECT TO authenticated
  USING (tenant_id = auth.uid());
CREATE POLICY extension_flows_insert ON public.extension_flows FOR INSERT TO authenticated
  WITH CHECK (tenant_id = auth.uid());
CREATE POLICY extension_flows_update ON public.extension_flows FOR UPDATE TO authenticated
  USING (tenant_id = auth.uid()) WITH CHECK (tenant_id = auth.uid());

REVOKE ALL ON public.extension_flows FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.extension_flows TO authenticated;
GRANT ALL ON public.extension_flows TO service_role;

CREATE FUNCTION public.stamp_extension_flows() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER extension_flows_stamp BEFORE INSERT OR UPDATE ON public.extension_flows
  FOR EACH ROW EXECUTE FUNCTION public.stamp_extension_flows();
