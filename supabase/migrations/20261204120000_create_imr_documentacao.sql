-- Módulo de Documentação Mensal do Fornecedor (IMR) com anexação automática no SUAP.
-- Isolado por órgão (org_id) e campus (campus_uasg).
-- O portal externo do fornecedor não recebe acesso anon direto: opera exclusivamente via
-- Edge Function (fornecedor-imr-portal) com Signed URLs no bucket privado imr-fornecedor-docs.

-- ---------------------------------------------------------------------------
-- 1. Bucket privado e políticas de Storage
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'imr-fornecedor-docs',
  'imr-fornecedor-docs',
  false,
  41943040,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.oasis.opendocument.spreadsheet'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Função auxiliar de permissão e trigger de updated_at
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.imr_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.imr_stamp_batch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_imr_documentacao()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_superadmin_jwt()
    OR EXISTS (
      SELECT 1
      FROM public.user_group_memberships membership
      JOIN public.user_groups group_row ON group_row.id = membership.group_id
      WHERE membership.user_id = auth.uid()
        AND group_row.slug IN ('diretores', 'fiscal-contratos', 'fiscais-de-contratos', 'teste')
    )
    OR EXISTS (
      SELECT 1
      FROM public.user_group_memberships membership
      JOIN public.user_group_screen_permissions perm ON perm.group_id = membership.group_id
      WHERE membership.user_id = auth.uid()
        AND perm.screen_id = 'imr-documentacao'
        AND perm.can_access = true
    );
$$;

REVOKE ALL ON FUNCTION public.can_manage_imr_documentacao() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_imr_documentacao() TO authenticated;

-- Políticas de storage.objects (nenhum acesso anon/public)
DROP POLICY IF EXISTS imr_fornecedor_docs_select ON storage.objects;
CREATE POLICY imr_fornecedor_docs_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'imr-fornecedor-docs'
    AND (
      public.is_superadmin_jwt()
      OR (
        (storage.foldername(name))[1] = public.current_user_org_id()::text
        AND public.can_manage_imr_documentacao()
      )
    )
  );

DROP POLICY IF EXISTS imr_fornecedor_docs_insert ON storage.objects;
CREATE POLICY imr_fornecedor_docs_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'imr-fornecedor-docs'
    AND array_length(storage.foldername(name), 1) >= 4
    AND (
      public.is_superadmin_jwt()
      OR (
        (storage.foldername(name))[1] = public.current_user_org_id()::text
        AND public.can_manage_imr_documentacao()
      )
    )
  );

DROP POLICY IF EXISTS imr_fornecedor_docs_update ON storage.objects;
CREATE POLICY imr_fornecedor_docs_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'imr-fornecedor-docs'
    AND (
      public.is_superadmin_jwt()
      OR (
        (storage.foldername(name))[1] = public.current_user_org_id()::text
        AND public.can_manage_imr_documentacao()
      )
    )
  )
  WITH CHECK (
    bucket_id = 'imr-fornecedor-docs'
    AND (
      public.is_superadmin_jwt()
      OR (
        (storage.foldername(name))[1] = public.current_user_org_id()::text
        AND public.can_manage_imr_documentacao()
      )
    )
  );

DROP POLICY IF EXISTS imr_fornecedor_docs_delete ON storage.objects;
CREATE POLICY imr_fornecedor_docs_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'imr-fornecedor-docs'
    AND (
      public.is_superadmin_jwt()
      OR (
        (storage.foldername(name))[1] = public.current_user_org_id()::text
        AND public.can_manage_imr_documentacao()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Tabelas principais do módulo IMR
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.imr_contratos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  contrato_api_id uuid REFERENCES public.contratos_api(id) ON DELETE SET NULL,
  contrato_numero text NOT NULL CHECK (btrim(contrato_numero) <> ''),
  objeto text NOT NULL DEFAULT '',
  fornecedor_nome text NOT NULL CHECK (btrim(fornecedor_nome) <> ''),
  fornecedor_cnpj text NOT NULL DEFAULT '',
  preposto_nome text NOT NULL DEFAULT '',
  preposto_email text NOT NULL DEFAULT '',
  dia_vencimento_mensal integer NOT NULL DEFAULT 5 CHECK (dia_vencimento_mensal BETWEEN 1 AND 28),
  suap_processo_padrao text NOT NULL DEFAULT '',
  suap_processo_id_padrao text NOT NULL DEFAULT '' CHECK (suap_processo_id_padrao = '' OR suap_processo_id_padrao ~ '^\d{1,20}$'),
  ativo boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS imr_contratos_org_campus_api_uidx
  ON public.imr_contratos (org_id, campus_uasg, contrato_api_id)
  WHERE contrato_api_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS imr_contratos_org_campus_ativo_idx
  ON public.imr_contratos (org_id, campus_uasg, ativo, contrato_numero);

DROP TRIGGER IF EXISTS trg_imr_contratos_updated_at ON public.imr_contratos;
CREATE TRIGGER trg_imr_contratos_updated_at
  BEFORE UPDATE ON public.imr_contratos
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.imr_contrato_itens_padrao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  imr_contrato_id uuid NOT NULL REFERENCES public.imr_contratos(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  titulo text NOT NULL CHECK (btrim(titulo) <> '' AND length(titulo) <= 200),
  instrucoes text NOT NULL DEFAULT '' CHECK (length(instrucoes) <= 1000),
  formatos_aceitos text NOT NULL DEFAULT 'pdf' CHECK (formatos_aceitos IN ('pdf', 'planilha', 'ambos')),
  obrigatorio boolean NOT NULL DEFAULT true,
  anexar_no_suap boolean NOT NULL DEFAULT true,
  planilha_acao_suap text NOT NULL DEFAULT 'converter_pdf' CHECK (planilha_acao_suap IN ('converter_pdf', 'somente_conferencia', 'enviar_original')),
  suap_tipo_conferencia text NOT NULL DEFAULT 'Cópia Simples' CHECK (length(suap_tipo_conferencia) <= 120),
  suap_tipo_documento text NOT NULL DEFAULT 'Documentação Complementar' CHECK (length(suap_tipo_documento) <= 120),
  suap_assunto_template text NOT NULL DEFAULT '{documento} - {competencia}' CHECK (length(suap_assunto_template) <= 200),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_contrato_itens_padrao_contrato_order_idx
  ON public.imr_contrato_itens_padrao (imr_contrato_id, sort_order);

DROP TRIGGER IF EXISTS trg_imr_contrato_itens_padrao_updated_at ON public.imr_contrato_itens_padrao;
CREATE TRIGGER trg_imr_contrato_itens_padrao_updated_at
  BEFORE UPDATE ON public.imr_contrato_itens_padrao
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.imr_competencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  imr_contrato_id uuid NOT NULL REFERENCES public.imr_contratos(id) ON DELETE CASCADE,
  ano integer NOT NULL CHECK (ano BETWEEN 2020 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  prazo_entrega date,
  status text NOT NULL DEFAULT 'aguardando_fornecedor' CHECK (
    status IN (
      'aguardando_fornecedor',
      'em_conferencia',
      'com_pendencias',
      'pronto_suap',
      'anexando_suap',
      'anexado_suap',
      'concluido'
    )
  ),
  suap_processo_numero text NOT NULL DEFAULT '',
  suap_processo_id text NOT NULL DEFAULT '' CHECK (suap_processo_id = '' OR suap_processo_id ~ '^\d{1,20}$'),
  access_token_hash text UNIQUE,
  token_expires_at timestamptz,
  token_revoked_at timestamptz,
  require_cnpj_check boolean NOT NULL DEFAULT true,
  submitted_at timestamptz,
  submitted_by_name text,
  submitted_by_email text,
  submission_protocol text,
  observacoes_fiscais text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (imr_contrato_id, ano, mes)
);

CREATE INDEX IF NOT EXISTS imr_competencias_org_campus_periodo_idx
  ON public.imr_competencias (org_id, campus_uasg, ano DESC, mes DESC, status);

DROP TRIGGER IF EXISTS trg_imr_competencias_updated_at ON public.imr_competencias;
CREATE TRIGGER trg_imr_competencias_updated_at
  BEFORE UPDATE ON public.imr_competencias
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.imr_competencia_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.imr_competencias(id) ON DELETE CASCADE,
  item_padrao_id uuid REFERENCES public.imr_contrato_itens_padrao(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  titulo text NOT NULL CHECK (btrim(titulo) <> '' AND length(titulo) <= 200),
  instrucoes text NOT NULL DEFAULT '',
  formatos_aceitos text NOT NULL DEFAULT 'pdf' CHECK (formatos_aceitos IN ('pdf', 'planilha', 'ambos')),
  obrigatorio boolean NOT NULL DEFAULT true,
  anexar_no_suap boolean NOT NULL DEFAULT true,
  planilha_acao_suap text NOT NULL DEFAULT 'converter_pdf' CHECK (planilha_acao_suap IN ('converter_pdf', 'somente_conferencia', 'enviar_original')),
  suap_tipo_conferencia text NOT NULL DEFAULT 'Cópia Simples' CHECK (length(suap_tipo_conferencia) <= 120),
  suap_tipo_documento text NOT NULL DEFAULT 'Documentação Complementar' CHECK (length(suap_tipo_documento) <= 120),
  suap_assunto text NOT NULL DEFAULT '' CHECK (length(suap_assunto) <= 200),
  file_name text,
  mime_type text,
  byte_size integer CHECK (byte_size IS NULL OR byte_size BETWEEN 1 AND 41943040),
  storage_path text,
  sha256 text,
  version_number integer NOT NULL DEFAULT 0 CHECK (version_number >= 0),
  uploaded_at timestamptz,
  uploaded_by_name text,
  uploaded_by_email text,
  suap_pdf_storage_path text,
  suap_pdf_file_name text,
  suap_pdf_byte_size integer CHECK (suap_pdf_byte_size IS NULL OR suap_pdf_byte_size BETWEEN 1 AND 41943040),
  review_status text NOT NULL DEFAULT 'pendente' CHECK (review_status IN ('pendente', 'enviado', 'aprovado', 'rejeitado', 'nao_se_aplica')),
  review_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by_email text,
  reviewed_at timestamptz,
  suap_upload_status text NOT NULL DEFAULT 'pendente' CHECK (suap_upload_status IN ('nao_aplicavel', 'pendente', 'na_fila', 'anexado', 'erro')),
  suap_uploaded_at timestamptz,
  suap_uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  suap_document_id text,
  suap_upload_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_competencia_documentos_comp_order_idx
  ON public.imr_competencia_documentos (competencia_id, sort_order);

DROP TRIGGER IF EXISTS trg_imr_competencia_documentos_updated_at ON public.imr_competencia_documentos;
CREATE TRIGGER trg_imr_competencia_documentos_updated_at
  BEFORE UPDATE ON public.imr_competencia_documentos
  FOR EACH ROW EXECUTE FUNCTION public.imr_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.imr_documento_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.imr_competencias(id) ON DELETE CASCADE,
  documento_id uuid REFERENCES public.imr_competencia_documentos(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (
    event_type IN (
      'link_gerado',
      'link_revogado',
      'fornecedor_envio',
      'fornecedor_concluiu',
      'fiscal_aprovou',
      'fiscal_rejeitou',
      'fiscal_nao_aplica',
      'suap_fila_iniciada',
      'suap_anexado',
      'suap_erro',
      'notificacao_email'
    )
  ),
  actor_type text NOT NULL CHECK (actor_type IN ('fiscal', 'fornecedor', 'extensao', 'sistema')),
  actor_name text,
  actor_email text,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_documento_eventos_comp_created_idx
  ON public.imr_documento_eventos (competencia_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.imr_suap_upload_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.default_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  competencia_id uuid NOT NULL REFERENCES public.imr_competencias(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  suap_processo_id text NOT NULL DEFAULT '' CHECK (suap_processo_id = '' OR suap_processo_id ~ '^\d{1,20}$'),
  suap_processo_key text NOT NULL DEFAULT '' CHECK (suap_processo_key = '' OR suap_processo_key ~ '^\d{17}$'),
  suap_processo_numero text NOT NULL DEFAULT '',
  document_ids uuid[] NOT NULL DEFAULT '{}',
  auto_advance_step1 boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'paused', 'completed', 'cancelled')),
  open_requested boolean NOT NULL DEFAULT true,
  opened_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS imr_suap_upload_batches_user_status_idx
  ON public.imr_suap_upload_batches (requested_by, status, updated_at DESC);

DROP TRIGGER IF EXISTS trg_imr_suap_upload_batches_stamp ON public.imr_suap_upload_batches;
CREATE TRIGGER trg_imr_suap_upload_batches_stamp
  BEFORE INSERT OR UPDATE ON public.imr_suap_upload_batches
  FOR EACH ROW EXECUTE FUNCTION public.imr_stamp_batch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. RLS e Grants
-- ---------------------------------------------------------------------------
ALTER TABLE public.imr_contratos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_contrato_itens_padrao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_competencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_competencia_documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_documento_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imr_suap_upload_batches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.imr_contratos FROM anon, authenticated;
REVOKE ALL ON public.imr_contrato_itens_padrao FROM anon, authenticated;
REVOKE ALL ON public.imr_competencias FROM anon, authenticated;
REVOKE ALL ON public.imr_competencia_documentos FROM anon, authenticated;
REVOKE ALL ON public.imr_documento_eventos FROM anon, authenticated;
REVOKE ALL ON public.imr_suap_upload_batches FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_contratos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_contrato_itens_padrao TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_competencias TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_competencia_documentos TO authenticated;
GRANT SELECT, INSERT ON public.imr_documento_eventos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imr_suap_upload_batches TO authenticated;

GRANT ALL ON public.imr_contratos TO service_role;
GRANT ALL ON public.imr_contrato_itens_padrao TO service_role;
GRANT ALL ON public.imr_competencias TO service_role;
GRANT ALL ON public.imr_competencia_documentos TO service_role;
GRANT ALL ON public.imr_documento_eventos TO service_role;
GRANT ALL ON public.imr_suap_upload_batches TO service_role;

-- Policies de imr_contratos
DROP POLICY IF EXISTS imr_contratos_access ON public.imr_contratos;
CREATE POLICY imr_contratos_access
  ON public.imr_contratos FOR ALL TO authenticated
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

-- Policies de imr_contrato_itens_padrao
DROP POLICY IF EXISTS imr_contrato_itens_padrao_access ON public.imr_contrato_itens_padrao;
CREATE POLICY imr_contrato_itens_padrao_access
  ON public.imr_contrato_itens_padrao FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.imr_contratos c
      WHERE c.id = imr_contrato_itens_padrao.imr_contrato_id
        AND (
          public.is_superadmin_jwt()
          OR (
            c.org_id = public.current_user_org_id()
            AND c.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.imr_contratos c
      WHERE c.id = imr_contrato_itens_padrao.imr_contrato_id
        AND (
          public.is_superadmin_jwt()
          OR (
            c.org_id = public.current_user_org_id()
            AND c.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  );

-- Policies de imr_competencias
DROP POLICY IF EXISTS imr_competencias_access ON public.imr_competencias;
CREATE POLICY imr_competencias_access
  ON public.imr_competencias FOR ALL TO authenticated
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

-- Policies de imr_competencia_documentos
DROP POLICY IF EXISTS imr_competencia_documentos_access ON public.imr_competencia_documentos;
CREATE POLICY imr_competencia_documentos_access
  ON public.imr_competencia_documentos FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.imr_competencias comp
      WHERE comp.id = imr_competencia_documentos.competencia_id
        AND (
          public.is_superadmin_jwt()
          OR (
            comp.org_id = public.current_user_org_id()
            AND comp.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.imr_competencias comp
      WHERE comp.id = imr_competencia_documentos.competencia_id
        AND (
          public.is_superadmin_jwt()
          OR (
            comp.org_id = public.current_user_org_id()
            AND comp.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  );

-- Policies de imr_documento_eventos (append-only: SELECT + INSERT)
DROP POLICY IF EXISTS imr_documento_eventos_select ON public.imr_documento_eventos;
CREATE POLICY imr_documento_eventos_select
  ON public.imr_documento_eventos FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.imr_competencias comp
      WHERE comp.id = imr_documento_eventos.competencia_id
        AND (
          public.is_superadmin_jwt()
          OR (
            comp.org_id = public.current_user_org_id()
            AND comp.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  );

DROP POLICY IF EXISTS imr_documento_eventos_insert ON public.imr_documento_eventos;
CREATE POLICY imr_documento_eventos_insert
  ON public.imr_documento_eventos FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.imr_competencias comp
      WHERE comp.id = imr_documento_eventos.competencia_id
        AND (
          public.is_superadmin_jwt()
          OR (
            comp.org_id = public.current_user_org_id()
            AND comp.campus_uasg = public.current_user_campus_uasg()
            AND public.can_manage_imr_documentacao()
          )
        )
    )
  );

-- Policies de imr_suap_upload_batches (restrita ao fiscal solicitante)
DROP POLICY IF EXISTS imr_suap_upload_batches_select ON public.imr_suap_upload_batches;
CREATE POLICY imr_suap_upload_batches_select
  ON public.imr_suap_upload_batches FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid()
    AND (
      public.is_superadmin_jwt()
      OR (
        org_id = public.current_user_org_id()
        AND campus_uasg = public.current_user_campus_uasg()
        AND public.can_manage_imr_documentacao()
      )
    )
  );

DROP POLICY IF EXISTS imr_suap_upload_batches_insert ON public.imr_suap_upload_batches;
CREATE POLICY imr_suap_upload_batches_insert
  ON public.imr_suap_upload_batches FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = auth.uid()
    AND (
      public.is_superadmin_jwt()
      OR (
        org_id = public.current_user_org_id()
        AND campus_uasg = public.current_user_campus_uasg()
        AND public.can_manage_imr_documentacao()
      )
    )
  );

DROP POLICY IF EXISTS imr_suap_upload_batches_update ON public.imr_suap_upload_batches;
CREATE POLICY imr_suap_upload_batches_update
  ON public.imr_suap_upload_batches FOR UPDATE TO authenticated
  USING (requested_by = auth.uid())
  WITH CHECK (requested_by = auth.uid());

DROP POLICY IF EXISTS imr_suap_upload_batches_delete ON public.imr_suap_upload_batches;
CREATE POLICY imr_suap_upload_batches_delete
  ON public.imr_suap_upload_batches FOR DELETE TO authenticated
  USING (requested_by = auth.uid());

-- ---------------------------------------------------------------------------
-- 5. Registro da tela e permissões padrão de grupos e órgãos
-- ---------------------------------------------------------------------------
INSERT INTO public.app_screens (id, screen_group_id, name, path, sort_order, is_admin_only, is_active)
VALUES (
  'imr-documentacao',
  'contratos',
  'Documentação IMR',
  '/imr-documentacao',
  15,
  false,
  true
)
ON CONFLICT (id) DO UPDATE SET
  screen_group_id = EXCLUDED.screen_group_id,
  name = EXCLUDED.name,
  path = EXCLUDED.path,
  sort_order = EXCLUDED.sort_order,
  is_admin_only = EXCLUDED.is_admin_only,
  is_active = EXCLUDED.is_active;

INSERT INTO public.org_module_permissions (org_id, screen_id, can_access)
SELECT id, 'imr-documentacao', true
FROM public.orgs
ON CONFLICT (org_id, screen_id) DO NOTHING;

INSERT INTO public.user_group_screen_permissions (group_id, screen_id, can_access)
SELECT id, 'imr-documentacao', true
FROM public.user_groups
WHERE slug IN ('diretores', 'fiscais-de-contratos', 'fiscal-contratos')
ON CONFLICT (group_id, screen_id) DO UPDATE SET
  can_access = true,
  updated_at = now();
