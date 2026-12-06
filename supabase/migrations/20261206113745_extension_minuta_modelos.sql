-- Modelos de minuta (contrato) criados pelo servidor nas configurações da extensão SIAGES.
-- Ficam no banco, e não no chrome.storage.sync, porque um contrato passa do limite de 8 KB do Chrome.
-- O SIAGES lê os modelos do próprio usuário na tela do pregão para gerar a minuta.
CREATE TABLE public.extension_minuta_modelos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'contrato' CHECK (tipo IN ('contrato')),
  nome text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
  texto text NOT NULL CHECK (char_length(btrim(texto)) > 0 AND octet_length(texto) <= 262144),
  -- Documento do SUAP clonado pelo botão "Criar no SUAP" (opcional; o SIAGES pede o número se faltar).
  suap_modelo_id text CHECK (suap_modelo_id IS NULL OR suap_modelo_id ~ '^[0-9]{1,12}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX extension_minuta_modelos_tenant_idx ON public.extension_minuta_modelos (tenant_id, tipo);

ALTER TABLE public.extension_minuta_modelos ENABLE ROW LEVEL SECURITY;
CREATE POLICY extension_minuta_modelos_select ON public.extension_minuta_modelos FOR SELECT TO authenticated
  USING (tenant_id = auth.uid());
CREATE POLICY extension_minuta_modelos_insert ON public.extension_minuta_modelos FOR INSERT TO authenticated
  WITH CHECK (tenant_id = auth.uid());
CREATE POLICY extension_minuta_modelos_update ON public.extension_minuta_modelos FOR UPDATE TO authenticated
  USING (tenant_id = auth.uid()) WITH CHECK (tenant_id = auth.uid());
CREATE POLICY extension_minuta_modelos_delete ON public.extension_minuta_modelos FOR DELETE TO authenticated
  USING (tenant_id = auth.uid());

REVOKE ALL ON public.extension_minuta_modelos FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extension_minuta_modelos TO authenticated;
GRANT ALL ON public.extension_minuta_modelos TO service_role;

CREATE FUNCTION public.stamp_extension_minuta_modelos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER extension_minuta_modelos_stamp BEFORE INSERT OR UPDATE ON public.extension_minuta_modelos
  FOR EACH ROW EXECUTE FUNCTION public.stamp_extension_minuta_modelos();
