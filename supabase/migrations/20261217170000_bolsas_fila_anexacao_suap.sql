-- Bolsas: fila de anexação no SUAP pela extensão (mesmo caminho do IMR).
-- A coordenação marca parcelas na aba Financeiro e clica em "Anexar no processo": o SIAGES grava aqui os PDFs
-- aprovados, e a extensão (bolsa-upload-bridge.js) abre o upload do processo no SUAP com cada arquivo já anexado.
-- Ao concluir cada upload, a extensão grava anexado_suap_em em bolsa_competencia_documentos.

CREATE TABLE IF NOT EXISTS public.bolsa_suap_upload_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  competencia_ids uuid[] NOT NULL DEFAULT '{}',
  document_ids uuid[] NOT NULL CHECK (cardinality(document_ids) > 0),
  requested_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  suap_processo_numero text NOT NULL DEFAULT '',
  suap_processo_key text NOT NULL DEFAULT '' CHECK (suap_processo_key = '' OR suap_processo_key ~ '^[0-9]{17}$'),
  suap_processo_id text NOT NULL DEFAULT '' CHECK (suap_processo_id = '' OR suap_processo_id ~ '^[0-9]{1,20}$'),
  auto_advance_step1 boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'paused', 'cancelled')),
  open_requested boolean NOT NULL DEFAULT true,
  opened_at timestamptz,
  ultimo_erro text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bolsa_suap_upload_batches_abrir_idx
  ON public.bolsa_suap_upload_batches (updated_at DESC)
  WHERE open_requested AND opened_at IS NULL;
CREATE INDEX IF NOT EXISTS bolsa_suap_upload_batches_projeto_idx
  ON public.bolsa_suap_upload_batches (projeto_id, created_at DESC);

CREATE TRIGGER trg_bolsa_suap_upload_batches_touch
  BEFORE UPDATE ON public.bolsa_suap_upload_batches
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_touch_updated_at();

ALTER TABLE public.bolsa_suap_upload_batches ENABLE ROW LEVEL SECURITY;

-- Só quem gere o projeto cria, vê e avança a fila (a extensão usa o JWT dessa pessoa).
CREATE POLICY bolsa_suap_upload_batches_select ON public.bolsa_suap_upload_batches FOR SELECT TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id));
CREATE POLICY bolsa_suap_upload_batches_insert ON public.bolsa_suap_upload_batches FOR INSERT TO authenticated
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id) AND requested_by = auth.uid());
CREATE POLICY bolsa_suap_upload_batches_update ON public.bolsa_suap_upload_batches FOR UPDATE TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id))
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id));

GRANT SELECT, INSERT, UPDATE ON public.bolsa_suap_upload_batches TO authenticated;
GRANT ALL ON public.bolsa_suap_upload_batches TO service_role;
