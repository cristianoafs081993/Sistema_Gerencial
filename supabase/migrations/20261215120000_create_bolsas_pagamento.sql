-- Módulo Bolsas: pagamento de bolsas de projetos de ensino, pesquisa e extensão.
-- Desenho espelhado no módulo IMR (competência mensal, documentos por mês, avaliação e histórico).
--
-- Papéis:
-- - coordenação do tipo de bolsa (grupos coordenacao-bolsas-ensino/-extensao/-pesquisa, ou
--   coordenacao-bolsas para todos os tipos): cadastra projetos, bolsistas e orçamento, avalia o mês
--   e monta os lotes de pagamento do seu campus;
-- - orientador: identificado no projeto pelo usuário ou pela matrícula SUAP; vê só os seus projetos,
--   envia os PDFs do mês e gera o despacho dele. Não lê CPF nem dados bancários dos alunos;
-- - COFIN (grupo cofinc): lê os lotes do campus, baixa a lista de pagamento e registra a OB.
--
-- Nenhuma tabela recebe acesso anon. Toda política usa (select auth.uid()) ou funções auxiliares
-- SECURITY DEFINER com search_path vazio.
-- Reversão: siages/bolsas/reverter_bolsas.sql na pasta do projeto.

-- ---------------------------------------------------------------------------
-- 1. Bucket privado dos PDFs do orientador (só PDF, até 10 MB)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('bolsas-docs', 'bolsas-docs', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bolsa_projetos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.current_user_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  titulo text NOT NULL CHECK (length(btrim(titulo)) > 0),
  tipo text NOT NULL CHECK (tipo IN ('ensino', 'pesquisa', 'extensao')),
  edital text NOT NULL DEFAULT '',
  processo_suap text NOT NULL DEFAULT '',
  empenho text NOT NULL DEFAULT '',
  vigencia_inicio date,
  vigencia_fim date,
  orientador_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  orientador_nome text NOT NULL DEFAULT '',
  orientador_matricula text NOT NULL DEFAULT '',
  orientador_email text NOT NULL DEFAULT '',
  orcamento_total numeric(14, 2) NOT NULL DEFAULT 0 CHECK (orcamento_total >= 0),
  situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'encerrado', 'cancelado')),
  observacoes text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (vigencia_fim IS NULL OR vigencia_inicio IS NULL OR vigencia_fim >= vigencia_inicio)
);

CREATE INDEX IF NOT EXISTS bolsa_projetos_org_campus_idx ON public.bolsa_projetos (org_id, campus_uasg, tipo);
CREATE INDEX IF NOT EXISTS bolsa_projetos_orientador_user_idx ON public.bolsa_projetos (orientador_user_id) WHERE orientador_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bolsa_projetos_orientador_matricula_idx ON public.bolsa_projetos (orientador_matricula) WHERE orientador_matricula <> '';

CREATE TABLE IF NOT EXISTS public.bolsa_projeto_documentos_modelo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  titulo text NOT NULL CHECK (length(btrim(titulo)) > 0),
  instrucoes text NOT NULL DEFAULT '',
  obrigatorio boolean NOT NULL DEFAULT true,
  anexar_no_suap boolean NOT NULL DEFAULT true,
  suap_tipo_documento text NOT NULL DEFAULT '',
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bolsa_projeto_documentos_modelo_projeto_idx ON public.bolsa_projeto_documentos_modelo (projeto_id, ordem);

CREATE TABLE IF NOT EXISTS public.bolsa_bolsistas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(btrim(nome)) > 0),
  matricula text NOT NULL DEFAULT '',
  cpf text NOT NULL DEFAULT '' CHECK (cpf = '' OR cpf ~ '^\d{11}$'),
  email text NOT NULL DEFAULT '',
  recebe_bolsa boolean NOT NULL DEFAULT true,
  valor_mensal numeric(12, 2) NOT NULL DEFAULT 0 CHECK (valor_mensal >= 0),
  numero_parcelas integer NOT NULL DEFAULT 0 CHECK (numero_parcelas BETWEEN 0 AND 60),
  inicio_ano integer CHECK (inicio_ano IS NULL OR inicio_ano BETWEEN 2000 AND 2100),
  inicio_mes integer CHECK (inicio_mes IS NULL OR inicio_mes BETWEEN 1 AND 12),
  banco text NOT NULL DEFAULT '',
  agencia text NOT NULL DEFAULT '',
  conta text NOT NULL DEFAULT '',
  chave_pix text NOT NULL DEFAULT '',
  situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'desligado', 'substituido')),
  desligado_em date,
  substituido_por uuid REFERENCES public.bolsa_bolsistas(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT recebe_bolsa OR (inicio_ano IS NOT NULL AND inicio_mes IS NOT NULL) OR numero_parcelas = 0)
);

CREATE INDEX IF NOT EXISTS bolsa_bolsistas_projeto_idx ON public.bolsa_bolsistas (projeto_id, situacao);

CREATE TABLE IF NOT EXISTS public.bolsa_competencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL CHECK (campus_uasg ~ '^\d{6}$'),
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  prazo date,
  situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta', 'enviada', 'com_pendencia', 'aprovada', 'cancelada')),
  enviado_em timestamptz,
  enviado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  avaliado_em timestamptz,
  avaliado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  observacao text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (projeto_id, ano, mes)
);

CREATE INDEX IF NOT EXISTS bolsa_competencias_campus_mes_idx ON public.bolsa_competencias (org_id, campus_uasg, ano, mes, situacao);

CREATE TABLE IF NOT EXISTS public.bolsa_competencia_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia_id uuid NOT NULL REFERENCES public.bolsa_competencias(id) ON DELETE CASCADE,
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  modelo_id uuid REFERENCES public.bolsa_projeto_documentos_modelo(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  instrucoes text NOT NULL DEFAULT '',
  obrigatorio boolean NOT NULL DEFAULT true,
  anexar_no_suap boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  storage_path text,
  nome_arquivo text NOT NULL DEFAULT '',
  tamanho_bytes bigint CHECK (tamanho_bytes IS NULL OR tamanho_bytes >= 0),
  sha256 text NOT NULL DEFAULT '' CHECK (sha256 = '' OR sha256 ~ '^[0-9a-f]{64}$'),
  enviado_em timestamptz,
  enviado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  avaliacao text NOT NULL DEFAULT 'pendente_envio' CHECK (avaliacao IN ('pendente_envio', 'enviado', 'aprovado', 'rejeitado')),
  nota text NOT NULL DEFAULT '',
  avaliado_em timestamptz,
  avaliado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  anexado_suap_em timestamptz,
  suap_documento_id text NOT NULL DEFAULT '',
  apagar_em timestamptz,
  apagado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bolsa_competencia_documentos_comp_idx ON public.bolsa_competencia_documentos (competencia_id, ordem);
CREATE INDEX IF NOT EXISTS bolsa_competencia_documentos_apagar_idx
  ON public.bolsa_competencia_documentos (apagar_em)
  WHERE apagado_em IS NULL AND storage_path IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.bolsa_lotes_pagamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT public.current_user_org_id() REFERENCES public.orgs(id) ON DELETE CASCADE,
  campus_uasg text NOT NULL DEFAULT public.current_user_campus_uasg() CHECK (campus_uasg ~ '^\d{6}$'),
  ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  empenho text NOT NULL DEFAULT '',
  processo_suap text NOT NULL DEFAULT '',
  total numeric(14, 2) NOT NULL DEFAULT 0,
  situacao text NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto', 'enviado_cofin', 'pago', 'cancelado')),
  despachos_gerados_em timestamptz,
  lista_gerada_em timestamptz,
  enviado_cofin_em timestamptz,
  ob_numero text NOT NULL DEFAULT '',
  pago_em date,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bolsa_lotes_pagamento_campus_idx ON public.bolsa_lotes_pagamento (org_id, campus_uasg, ano DESC, mes DESC);

CREATE TABLE IF NOT EXISTS public.bolsa_parcelas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bolsista_id uuid NOT NULL REFERENCES public.bolsa_bolsistas(id) ON DELETE CASCADE,
  projeto_id uuid NOT NULL REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  numero integer NOT NULL CHECK (numero >= 1),
  ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  valor numeric(12, 2) NOT NULL CHECK (valor >= 0),
  situacao text NOT NULL DEFAULT 'prevista' CHECK (situacao IN ('prevista', 'liberada', 'em_processo', 'paga', 'cancelada')),
  competencia_id uuid REFERENCES public.bolsa_competencias(id) ON DELETE SET NULL,
  lote_id uuid REFERENCES public.bolsa_lotes_pagamento(id) ON DELETE SET NULL,
  ob_numero text NOT NULL DEFAULT '',
  pago_em date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bolsista_id, numero)
);

CREATE INDEX IF NOT EXISTS bolsa_parcelas_projeto_mes_idx ON public.bolsa_parcelas (projeto_id, ano, mes, situacao);
CREATE INDEX IF NOT EXISTS bolsa_parcelas_lote_idx ON public.bolsa_parcelas (lote_id) WHERE lote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bolsa_parcelas_competencia_idx ON public.bolsa_parcelas (competencia_id) WHERE competencia_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.bolsa_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projeto_id uuid REFERENCES public.bolsa_projetos(id) ON DELETE CASCADE,
  competencia_id uuid REFERENCES public.bolsa_competencias(id) ON DELETE CASCADE,
  lote_id uuid REFERENCES public.bolsa_lotes_pagamento(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (length(btrim(tipo)) > 0),
  autor uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  detalhes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (projeto_id IS NOT NULL OR lote_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS bolsa_eventos_projeto_idx ON public.bolsa_eventos (projeto_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bolsa_eventos_lote_idx ON public.bolsa_eventos (lote_id, created_at DESC) WHERE lote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bolsa_eventos_competencia_idx ON public.bolsa_eventos (competencia_id) WHERE competencia_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Gatilhos: updated_at, coerência de projeto_id e prazo de guarda dos PDFs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bolsa_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bolsa_projetos', 'bolsa_bolsistas', 'bolsa_competencias', 'bolsa_competencia_documentos', 'bolsa_lotes_pagamento', 'bolsa_parcelas']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%1$s_touch ON public.%1$I', t);
    EXECUTE format('CREATE TRIGGER trg_%1$s_touch BEFORE UPDATE ON public.%1$I FOR EACH ROW EXECUTE FUNCTION public.bolsa_touch_updated_at()', t);
  END LOOP;
END;
$$;

-- Competência herda órgão e campus do projeto; documento e parcela herdam o projeto do pai.
CREATE OR REPLACE FUNCTION public.bolsa_competencia_herdar_projeto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  SELECT p.org_id, p.campus_uasg INTO NEW.org_id, NEW.campus_uasg
  FROM public.bolsa_projetos p WHERE p.id = NEW.projeto_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolsa_competencias_herdar ON public.bolsa_competencias;
CREATE TRIGGER trg_bolsa_competencias_herdar
  BEFORE INSERT OR UPDATE OF projeto_id ON public.bolsa_competencias
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_competencia_herdar_projeto();

CREATE OR REPLACE FUNCTION public.bolsa_documento_herdar_projeto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  SELECT c.projeto_id INTO NEW.projeto_id FROM public.bolsa_competencias c WHERE c.id = NEW.competencia_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolsa_competencia_documentos_herdar ON public.bolsa_competencia_documentos;
CREATE TRIGGER trg_bolsa_competencia_documentos_herdar
  BEFORE INSERT OR UPDATE OF competencia_id, projeto_id ON public.bolsa_competencia_documentos
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_documento_herdar_projeto();

CREATE OR REPLACE FUNCTION public.bolsa_parcela_herdar_projeto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  SELECT b.projeto_id INTO NEW.projeto_id FROM public.bolsa_bolsistas b WHERE b.id = NEW.bolsista_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolsa_parcelas_herdar ON public.bolsa_parcelas;
CREATE TRIGGER trg_bolsa_parcelas_herdar
  BEFORE INSERT OR UPDATE OF bolsista_id, projeto_id ON public.bolsa_parcelas
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_parcela_herdar_projeto();

-- Prazo de guarda dos PDFs do orientador (decisão em aberto: trocar só aqui e em
-- src/lib/bolsas.ts, BOLSA_GUARDA_PDF). Hoje: 30 dias depois de anexado no SUAP;
-- se nunca for anexado, 90 dias depois do envio.
CREATE OR REPLACE FUNCTION public.bolsa_calcular_apagar_em(p_enviado_em timestamptz, p_anexado_suap_em timestamptz)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_anexado_suap_em IS NOT NULL THEN p_anexado_suap_em + interval '30 days'
    WHEN p_enviado_em IS NOT NULL THEN p_enviado_em + interval '90 days'
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.bolsa_documento_prazo_guarda()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.storage_path IS NULL OR NEW.apagado_em IS NOT NULL THEN
    NEW.apagar_em = NULL;
  ELSE
    NEW.apagar_em = public.bolsa_calcular_apagar_em(NEW.enviado_em, NEW.anexado_suap_em);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolsa_competencia_documentos_guarda ON public.bolsa_competencia_documentos;
CREATE TRIGGER trg_bolsa_competencia_documentos_guarda
  BEFORE INSERT OR UPDATE ON public.bolsa_competencia_documentos
  FOR EACH ROW EXECUTE FUNCTION public.bolsa_documento_prazo_guarda();

REVOKE ALL ON FUNCTION public.bolsa_touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bolsa_competencia_herdar_projeto() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bolsa_documento_herdar_projeto() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bolsa_parcela_herdar_projeto() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bolsa_documento_prazo_guarda() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Funções de permissão (SECURITY DEFINER, search_path vazio)
-- ---------------------------------------------------------------------------
-- Coordenação de um tipo de bolsa. p_tipo NULL = qualquer tipo.
CREATE OR REPLACE FUNCTION public.bolsa_eh_coordenacao(p_tipo text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_superadmin_jwt()
    OR EXISTS (
      SELECT 1
      FROM public.user_group_memberships m
      JOIN public.user_groups g ON g.id = m.group_id
      WHERE m.user_id = (SELECT auth.uid())
        AND (
          g.slug = 'coordenacao-bolsas'
          OR (p_tipo IS NULL AND g.slug IN ('coordenacao-bolsas-ensino', 'coordenacao-bolsas-pesquisa', 'coordenacao-bolsas-extensao'))
          OR g.slug = 'coordenacao-bolsas-' || p_tipo
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.bolsa_eh_cofin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_superadmin_jwt()
    OR EXISTS (
      SELECT 1
      FROM public.user_group_memberships m
      JOIN public.user_groups g ON g.id = m.group_id
      WHERE m.user_id = (SELECT auth.uid()) AND g.slug = 'cofinc'
    );
$$;

-- Orientador do projeto: pelo usuário vinculado ou pela matrícula SUAP do perfil.
CREATE OR REPLACE FUNCTION public.bolsa_eh_orientador(p_projeto_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bolsa_projetos p
    WHERE p.id = p_projeto_id
      AND (
        p.orientador_user_id = (SELECT auth.uid())
        OR (
          p.orientador_matricula <> ''
          AND p.orientador_matricula = (
            SELECT up.suap_matricula FROM public.user_profiles up WHERE up.user_id = (SELECT auth.uid())
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.bolsa_sou_orientador()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.bolsa_projetos p
    WHERE p.situacao = 'ativo'
      AND (
        p.orientador_user_id = (SELECT auth.uid())
        OR (
          p.orientador_matricula <> ''
          AND p.orientador_matricula = (
            SELECT up.suap_matricula FROM public.user_profiles up WHERE up.user_id = (SELECT auth.uid())
          )
        )
      )
  );
$$;

-- Coordenação do tipo do projeto, no órgão e campus de quem está logado.
CREATE OR REPLACE FUNCTION public.bolsa_pode_gerir_projeto(p_projeto_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bolsa_projetos p
    WHERE p.id = p_projeto_id
      AND (
        public.is_superadmin_jwt()
        OR (
          p.org_id = public.current_user_org_id()
          AND p.campus_uasg = public.current_user_campus_uasg()
          AND public.bolsa_eh_coordenacao(p.tipo)
        )
      )
  );
$$;

-- Leitura do projeto e do que não é dado pessoal: coordenação, COFIN do campus ou orientador.
CREATE OR REPLACE FUNCTION public.bolsa_pode_ver_projeto(p_projeto_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.bolsa_pode_gerir_projeto(p_projeto_id)
    OR public.bolsa_eh_orientador(p_projeto_id)
    OR EXISTS (
      SELECT 1
      FROM public.bolsa_projetos p
      WHERE p.id = p_projeto_id
        AND p.org_id = public.current_user_org_id()
        AND p.campus_uasg = public.current_user_campus_uasg()
        AND public.bolsa_eh_cofin()
    );
$$;

-- Dados pessoais dos bolsistas (CPF, conta, chave Pix): coordenação do projeto e COFIN do campus.
CREATE OR REPLACE FUNCTION public.bolsa_pode_ver_dados_pessoais(p_projeto_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.bolsa_pode_gerir_projeto(p_projeto_id)
    OR EXISTS (
      SELECT 1
      FROM public.bolsa_projetos p
      WHERE p.id = p_projeto_id
        AND p.org_id = public.current_user_org_id()
        AND p.campus_uasg = public.current_user_campus_uasg()
        AND public.bolsa_eh_cofin()
    );
$$;

-- Caminho no bucket: {org_id}/{campus_uasg}/{projeto_id}/{competencia_id}/{arquivo}.pdf
CREATE OR REPLACE FUNCTION public.bolsa_storage_pode(p_name text, p_escrita boolean)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_parts text[] := string_to_array(p_name, '/');
  v_projeto uuid;
  v_ok boolean;
BEGIN
  IF array_length(v_parts, 1) IS DISTINCT FROM 5 OR v_parts[3] !~ '^[0-9a-f-]{36}$' OR v_parts[4] !~ '^[0-9a-f-]{36}$' THEN
    RETURN false;
  END IF;
  v_projeto := v_parts[3]::uuid;

  SELECT EXISTS (
    SELECT 1
    FROM public.bolsa_projetos p
    JOIN public.bolsa_competencias c ON c.projeto_id = p.id
    WHERE p.id = v_projeto
      AND c.id = v_parts[4]::uuid
      AND p.org_id::text = v_parts[1]
      AND p.campus_uasg = v_parts[2]
  ) INTO v_ok;

  IF NOT v_ok THEN
    RETURN false;
  END IF;

  IF p_escrita THEN
    RETURN public.bolsa_pode_gerir_projeto(v_projeto) OR public.bolsa_eh_orientador(v_projeto);
  END IF;
  RETURN public.bolsa_pode_ver_projeto(v_projeto);
END;
$$;

REVOKE ALL ON FUNCTION public.bolsa_eh_coordenacao(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_eh_cofin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_eh_orientador(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_sou_orientador() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_pode_gerir_projeto(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_pode_ver_projeto(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_pode_ver_dados_pessoais(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_storage_pode(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bolsa_eh_coordenacao(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_eh_cofin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_eh_orientador(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_sou_orientador() TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_pode_gerir_projeto(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_pode_ver_projeto(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_pode_ver_dados_pessoais(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_storage_pode(text, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. RLS e grants (nenhum acesso anon)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bolsa_projetos', 'bolsa_projeto_documentos_modelo', 'bolsa_bolsistas', 'bolsa_competencias',
    'bolsa_competencia_documentos', 'bolsa_parcelas', 'bolsa_lotes_pagamento', 'bolsa_eventos']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolsa_projetos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolsa_projeto_documentos_modelo TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolsa_bolsistas TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolsa_competencias TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bolsa_competencia_documentos TO authenticated;
GRANT SELECT ON public.bolsa_parcelas TO authenticated;
GRANT SELECT, UPDATE ON public.bolsa_lotes_pagamento TO authenticated;
GRANT SELECT, INSERT ON public.bolsa_eventos TO authenticated;

-- bolsa_projetos
DROP POLICY IF EXISTS bolsa_projetos_select ON public.bolsa_projetos;
CREATE POLICY bolsa_projetos_select ON public.bolsa_projetos FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_projeto(id));

DROP POLICY IF EXISTS bolsa_projetos_insert ON public.bolsa_projetos;
CREATE POLICY bolsa_projetos_insert ON public.bolsa_projetos FOR INSERT TO authenticated
  WITH CHECK (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND public.bolsa_eh_coordenacao(tipo)
    )
  );

DROP POLICY IF EXISTS bolsa_projetos_update ON public.bolsa_projetos;
CREATE POLICY bolsa_projetos_update ON public.bolsa_projetos FOR UPDATE TO authenticated
  USING (public.bolsa_pode_gerir_projeto(id))
  WITH CHECK (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND public.bolsa_eh_coordenacao(tipo)
    )
  );

DROP POLICY IF EXISTS bolsa_projetos_delete ON public.bolsa_projetos;
CREATE POLICY bolsa_projetos_delete ON public.bolsa_projetos FOR DELETE TO authenticated
  USING (public.bolsa_pode_gerir_projeto(id));

-- Tabelas filhas: leitura por quem vê o projeto; escrita pela coordenação do projeto.
DROP POLICY IF EXISTS bolsa_projeto_documentos_modelo_select ON public.bolsa_projeto_documentos_modelo;
CREATE POLICY bolsa_projeto_documentos_modelo_select ON public.bolsa_projeto_documentos_modelo FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_projeto(projeto_id));
DROP POLICY IF EXISTS bolsa_projeto_documentos_modelo_write ON public.bolsa_projeto_documentos_modelo;
CREATE POLICY bolsa_projeto_documentos_modelo_write ON public.bolsa_projeto_documentos_modelo FOR ALL TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id))
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id));

-- Bolsistas guardam CPF e conta: o orientador não lê esta tabela (usa bolsa_bolsistas_resumo).
DROP POLICY IF EXISTS bolsa_bolsistas_select ON public.bolsa_bolsistas;
CREATE POLICY bolsa_bolsistas_select ON public.bolsa_bolsistas FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_dados_pessoais(projeto_id));
DROP POLICY IF EXISTS bolsa_bolsistas_write ON public.bolsa_bolsistas;
CREATE POLICY bolsa_bolsistas_write ON public.bolsa_bolsistas FOR ALL TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id))
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id));

DROP POLICY IF EXISTS bolsa_competencias_select ON public.bolsa_competencias;
CREATE POLICY bolsa_competencias_select ON public.bolsa_competencias FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_projeto(projeto_id));
DROP POLICY IF EXISTS bolsa_competencias_write ON public.bolsa_competencias;
CREATE POLICY bolsa_competencias_write ON public.bolsa_competencias FOR ALL TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id))
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id));

-- O orientador escreve nos documentos só pela função bolsa_registrar_documento.
DROP POLICY IF EXISTS bolsa_competencia_documentos_select ON public.bolsa_competencia_documentos;
CREATE POLICY bolsa_competencia_documentos_select ON public.bolsa_competencia_documentos FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_projeto(projeto_id));
DROP POLICY IF EXISTS bolsa_competencia_documentos_write ON public.bolsa_competencia_documentos;
CREATE POLICY bolsa_competencia_documentos_write ON public.bolsa_competencia_documentos FOR ALL TO authenticated
  USING (public.bolsa_pode_gerir_projeto(projeto_id))
  WITH CHECK (public.bolsa_pode_gerir_projeto(projeto_id));

DROP POLICY IF EXISTS bolsa_parcelas_select ON public.bolsa_parcelas;
CREATE POLICY bolsa_parcelas_select ON public.bolsa_parcelas FOR SELECT TO authenticated
  USING (public.bolsa_pode_ver_projeto(projeto_id));
-- Parcelas mudam só pelas funções (gerar, cancelar, aprovar mês, lote, pagamento).

-- Lotes: criados e alterados em massa só pelas funções; a tabela aceita UPDATE do processo SUAP e marcas.
DROP POLICY IF EXISTS bolsa_lotes_pagamento_select ON public.bolsa_lotes_pagamento;
CREATE POLICY bolsa_lotes_pagamento_select ON public.bolsa_lotes_pagamento FOR SELECT TO authenticated
  USING (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND (public.bolsa_eh_coordenacao(NULL) OR public.bolsa_eh_cofin())
    )
  );
DROP POLICY IF EXISTS bolsa_lotes_pagamento_update ON public.bolsa_lotes_pagamento;
CREATE POLICY bolsa_lotes_pagamento_update ON public.bolsa_lotes_pagamento FOR UPDATE TO authenticated
  USING (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND (public.bolsa_eh_coordenacao(NULL) OR public.bolsa_eh_cofin())
    )
  )
  WITH CHECK (
    public.is_superadmin_jwt()
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND (public.bolsa_eh_coordenacao(NULL) OR public.bolsa_eh_cofin())
    )
  );

-- Coluna a coluna, o UPDATE direto do lote fica restrito a dados de acompanhamento.
REVOKE UPDATE ON public.bolsa_lotes_pagamento FROM authenticated;
GRANT UPDATE (processo_suap, despachos_gerados_em, lista_gerada_em) ON public.bolsa_lotes_pagamento TO authenticated;

DROP POLICY IF EXISTS bolsa_eventos_select ON public.bolsa_eventos;
CREATE POLICY bolsa_eventos_select ON public.bolsa_eventos FOR SELECT TO authenticated
  USING (
    (projeto_id IS NOT NULL AND public.bolsa_pode_ver_projeto(projeto_id))
    OR (
      lote_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bolsa_lotes_pagamento l WHERE l.id = bolsa_eventos.lote_id
      )
    )
  );
DROP POLICY IF EXISTS bolsa_eventos_insert ON public.bolsa_eventos;
CREATE POLICY bolsa_eventos_insert ON public.bolsa_eventos FOR INSERT TO authenticated
  WITH CHECK (
    autor = (SELECT auth.uid())
    AND (
      (projeto_id IS NOT NULL AND public.bolsa_pode_ver_projeto(projeto_id))
      OR (
        projeto_id IS NULL AND lote_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.bolsa_lotes_pagamento l WHERE l.id = bolsa_eventos.lote_id
        )
      )
    )
  );

-- Storage: nenhum acesso anon; leitura por quem vê o projeto; escrita por coordenação ou orientador.
DROP POLICY IF EXISTS bolsas_docs_select ON storage.objects;
CREATE POLICY bolsas_docs_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'bolsas-docs' AND public.bolsa_storage_pode(name, false));

DROP POLICY IF EXISTS bolsas_docs_insert ON storage.objects;
CREATE POLICY bolsas_docs_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bolsas-docs' AND public.bolsa_storage_pode(name, true));

DROP POLICY IF EXISTS bolsas_docs_delete ON storage.objects;
CREATE POLICY bolsas_docs_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bolsas-docs' AND public.bolsa_storage_pode(name, true));

-- ---------------------------------------------------------------------------
-- 6. Funções do fluxo (validam o papel e gravam o histórico)
-- ---------------------------------------------------------------------------
-- Nome, matrícula e valor dos bolsistas, sem CPF nem conta (tela e despacho do orientador).
CREATE OR REPLACE FUNCTION public.bolsa_bolsistas_resumo(p_projeto_id uuid)
RETURNS TABLE (id uuid, nome text, matricula text, recebe_bolsa boolean, valor_mensal numeric, numero_parcelas integer, situacao text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.bolsa_pode_ver_projeto(p_projeto_id) THEN
    RAISE EXCEPTION 'Sem acesso a este projeto.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT b.id, b.nome, b.matricula, b.recebe_bolsa, b.valor_mensal, b.numero_parcelas, b.situacao
    FROM public.bolsa_bolsistas b
    WHERE b.projeto_id = p_projeto_id
    ORDER BY b.nome;
END;
$$;

-- Registra o PDF enviado para um documento do mês. Devolve o caminho anterior, para apagar.
CREATE OR REPLACE FUNCTION public.bolsa_registrar_documento(
  p_documento_id uuid,
  p_storage_path text,
  p_nome_arquivo text,
  p_tamanho_bytes bigint,
  p_sha256 text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_doc public.bolsa_competencia_documentos%ROWTYPE;
  v_comp public.bolsa_competencias%ROWTYPE;
  v_prefixo text;
  v_anterior text;
BEGIN
  SELECT * INTO v_doc FROM public.bolsa_competencia_documentos WHERE id = p_documento_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (public.bolsa_eh_orientador(v_doc.projeto_id) OR public.bolsa_pode_gerir_projeto(v_doc.projeto_id)) THEN
    RAISE EXCEPTION 'Sem permissão para enviar documentos deste projeto.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_comp FROM public.bolsa_competencias WHERE id = v_doc.competencia_id;
  IF v_comp.situacao NOT IN ('aberta', 'com_pendencia') THEN
    RAISE EXCEPTION 'O mês não aceita envio nesta situação (%).', v_comp.situacao USING ERRCODE = '22023';
  END IF;
  IF v_doc.avaliacao = 'aprovado' THEN
    RAISE EXCEPTION 'Documento já aprovado não pode ser substituído.' USING ERRCODE = '22023';
  END IF;
  v_prefixo := v_comp.org_id::text || '/' || v_comp.campus_uasg || '/' || v_comp.projeto_id::text || '/' || v_comp.id::text || '/';
  IF p_storage_path IS NULL OR left(p_storage_path, length(v_prefixo)) <> v_prefixo OR p_storage_path ~ '\.\.' THEN
    RAISE EXCEPTION 'Caminho do arquivo inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_tamanho_bytes IS NULL OR p_tamanho_bytes <= 0 OR p_tamanho_bytes > 10485760 THEN
    RAISE EXCEPTION 'O PDF deve ter até 10 MB.' USING ERRCODE = '22023';
  END IF;

  v_anterior := CASE WHEN v_doc.storage_path IS DISTINCT FROM p_storage_path THEN v_doc.storage_path END;

  UPDATE public.bolsa_competencia_documentos
  SET storage_path = p_storage_path,
      nome_arquivo = left(coalesce(p_nome_arquivo, ''), 255),
      tamanho_bytes = p_tamanho_bytes,
      sha256 = lower(coalesce(p_sha256, '')),
      enviado_em = now(),
      enviado_por = (SELECT auth.uid()),
      avaliacao = 'enviado',
      nota = '',
      avaliado_em = NULL,
      avaliado_por = NULL,
      anexado_suap_em = NULL,
      suap_documento_id = '',
      apagado_em = NULL
  WHERE id = p_documento_id;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor, detalhes)
  VALUES (v_doc.projeto_id, v_doc.competencia_id, 'documento_enviado', (SELECT auth.uid()),
    jsonb_build_object('documento_id', p_documento_id, 'titulo', v_doc.titulo, 'nome_arquivo', left(coalesce(p_nome_arquivo, ''), 255)));

  RETURN v_anterior;
END;
$$;

-- Orientador conclui o envio do mês (todos os obrigatórios com arquivo).
CREATE OR REPLACE FUNCTION public.bolsa_enviar_competencia(p_competencia_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.bolsa_competencias%ROWTYPE;
  v_faltando integer;
BEGIN
  SELECT * INTO v_comp FROM public.bolsa_competencias WHERE id = p_competencia_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mês não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (public.bolsa_eh_orientador(v_comp.projeto_id) OR public.bolsa_pode_gerir_projeto(v_comp.projeto_id)) THEN
    RAISE EXCEPTION 'Sem permissão para enviar este mês.' USING ERRCODE = '42501';
  END IF;
  IF v_comp.situacao NOT IN ('aberta', 'com_pendencia') THEN
    RAISE EXCEPTION 'O mês não aceita envio nesta situação (%).', v_comp.situacao USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_faltando
  FROM public.bolsa_competencia_documentos d
  WHERE d.competencia_id = p_competencia_id
    AND d.obrigatorio
    AND (d.storage_path IS NULL OR d.avaliacao IN ('pendente_envio', 'rejeitado'));
  IF v_faltando > 0 THEN
    RAISE EXCEPTION 'Faltam % documento(s) obrigatório(s).', v_faltando USING ERRCODE = '22023';
  END IF;

  UPDATE public.bolsa_competencias
  SET situacao = 'enviada', enviado_em = now(), enviado_por = (SELECT auth.uid())
  WHERE id = p_competencia_id;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor)
  VALUES (v_comp.projeto_id, p_competencia_id, 'mes_enviado', (SELECT auth.uid()));
END;
$$;

-- Coordenação aprova o mês e libera as parcelas dos bolsistas escolhidos.
CREATE OR REPLACE FUNCTION public.bolsa_aprovar_competencia(p_competencia_id uuid, p_bolsista_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_comp public.bolsa_competencias%ROWTYPE;
  v_liberadas integer;
BEGIN
  SELECT * INTO v_comp FROM public.bolsa_competencias WHERE id = p_competencia_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mês não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_comp.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto aprova o mês.' USING ERRCODE = '42501';
  END IF;
  IF v_comp.situacao NOT IN ('enviada', 'com_pendencia', 'aberta', 'aprovada') THEN
    RAISE EXCEPTION 'O mês não pode ser aprovado nesta situação (%).', v_comp.situacao USING ERRCODE = '22023';
  END IF;

  UPDATE public.bolsa_competencias
  SET situacao = 'aprovada', avaliado_em = now(), avaliado_por = (SELECT auth.uid())
  WHERE id = p_competencia_id;

  UPDATE public.bolsa_parcelas pa
  SET situacao = 'liberada', competencia_id = p_competencia_id
  FROM public.bolsa_bolsistas b
  WHERE pa.bolsista_id = b.id
    AND b.projeto_id = v_comp.projeto_id
    AND b.id = ANY (coalesce(p_bolsista_ids, ARRAY[]::uuid[]))
    AND pa.ano = v_comp.ano
    AND pa.mes = v_comp.mes
    AND pa.situacao = 'prevista';
  GET DIAGNOSTICS v_liberadas = ROW_COUNT;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor, detalhes)
  VALUES (v_comp.projeto_id, p_competencia_id, 'mes_aprovado', (SELECT auth.uid()),
    jsonb_build_object('parcelas_liberadas', v_liberadas, 'bolsistas', to_jsonb(coalesce(p_bolsista_ids, ARRAY[]::uuid[]))));

  RETURN v_liberadas;
END;
$$;

-- Cria um lote com parcelas liberadas do campus. Todas precisam ser do mesmo mês e empenho.
CREATE OR REPLACE FUNCTION public.bolsa_criar_lote(p_parcela_ids uuid[], p_processo_suap text DEFAULT '')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lote uuid;
  v_total numeric(14, 2);
  v_qtd integer;
  v_ano integer;
  v_mes integer;
  v_empenho text;
  v_org uuid;
  v_campus text;
BEGIN
  IF p_parcela_ids IS NULL OR cardinality(p_parcela_ids) = 0 THEN
    RAISE EXCEPTION 'Escolha ao menos uma parcela.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.bolsa_parcelas WHERE id = ANY (p_parcela_ids) FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.bolsa_parcelas pa
    WHERE pa.id = ANY (p_parcela_ids)
      AND (pa.situacao <> 'liberada' OR pa.lote_id IS NOT NULL OR NOT public.bolsa_pode_gerir_projeto(pa.projeto_id))
  ) THEN
    RAISE EXCEPTION 'Há parcela fora da situação liberada ou de projeto que você não coordena.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), sum(pa.valor), min(pa.ano), min(pa.mes), min(p.empenho), min(p.org_id::text)::uuid, min(p.campus_uasg)
  INTO v_qtd, v_total, v_ano, v_mes, v_empenho, v_org, v_campus
  FROM public.bolsa_parcelas pa
  JOIN public.bolsa_projetos p ON p.id = pa.projeto_id
  WHERE pa.id = ANY (p_parcela_ids);

  IF v_qtd <> cardinality(p_parcela_ids) THEN
    RAISE EXCEPTION 'Parcela não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF (
    SELECT count(DISTINCT (pa.ano, pa.mes, p.empenho, p.org_id, p.campus_uasg))
    FROM public.bolsa_parcelas pa
    JOIN public.bolsa_projetos p ON p.id = pa.projeto_id
    WHERE pa.id = ANY (p_parcela_ids)
  ) > 1 THEN
    RAISE EXCEPTION 'Um lote junta parcelas do mesmo mês e do mesmo empenho.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.bolsa_lotes_pagamento (org_id, campus_uasg, ano, mes, empenho, processo_suap, total, created_by)
  VALUES (v_org, v_campus, v_ano, v_mes, v_empenho, coalesce(p_processo_suap, ''), v_total, (SELECT auth.uid()))
  RETURNING id INTO v_lote;

  UPDATE public.bolsa_parcelas SET situacao = 'em_processo', lote_id = v_lote WHERE id = ANY (p_parcela_ids);

  INSERT INTO public.bolsa_eventos (lote_id, tipo, autor, detalhes)
  VALUES (v_lote, 'lote_criado', (SELECT auth.uid()), jsonb_build_object('parcelas', v_qtd, 'total', v_total));

  RETURN v_lote;
END;
$$;

-- Envia o lote à COFIN (coordenação).
CREATE OR REPLACE FUNCTION public.bolsa_enviar_lote_cofin(p_lote_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lote public.bolsa_lotes_pagamento%ROWTYPE;
BEGIN
  SELECT * INTO v_lote FROM public.bolsa_lotes_pagamento WHERE id = p_lote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    public.is_superadmin_jwt()
    OR (v_lote.org_id = public.current_user_org_id() AND v_lote.campus_uasg = public.current_user_campus_uasg() AND public.bolsa_eh_coordenacao(NULL))
  ) THEN
    RAISE EXCEPTION 'Só a coordenação envia o lote à COFIN.' USING ERRCODE = '42501';
  END IF;
  IF v_lote.situacao <> 'aberto' THEN
    RAISE EXCEPTION 'O lote já foi enviado ou encerrado.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.bolsa_lotes_pagamento SET situacao = 'enviado_cofin', enviado_cofin_em = now() WHERE id = p_lote_id;
  INSERT INTO public.bolsa_eventos (lote_id, tipo, autor) VALUES (p_lote_id, 'lote_enviado_cofin', (SELECT auth.uid()));
END;
$$;

-- Cancela o lote e devolve as parcelas à situação liberada (antes do pagamento).
CREATE OR REPLACE FUNCTION public.bolsa_cancelar_lote(p_lote_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lote public.bolsa_lotes_pagamento%ROWTYPE;
BEGIN
  SELECT * INTO v_lote FROM public.bolsa_lotes_pagamento WHERE id = p_lote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    public.is_superadmin_jwt()
    OR (v_lote.org_id = public.current_user_org_id() AND v_lote.campus_uasg = public.current_user_campus_uasg() AND public.bolsa_eh_coordenacao(NULL))
  ) THEN
    RAISE EXCEPTION 'Só a coordenação cancela o lote.' USING ERRCODE = '42501';
  END IF;
  IF v_lote.situacao NOT IN ('aberto', 'enviado_cofin') THEN
    RAISE EXCEPTION 'Lote pago ou já cancelado não pode ser cancelado.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.bolsa_parcelas SET situacao = 'liberada', lote_id = NULL WHERE lote_id = p_lote_id AND situacao = 'em_processo';
  UPDATE public.bolsa_lotes_pagamento SET situacao = 'cancelado' WHERE id = p_lote_id;
  INSERT INTO public.bolsa_eventos (lote_id, tipo, autor) VALUES (p_lote_id, 'lote_cancelado', (SELECT auth.uid()));
END;
$$;

-- COFIN (ou coordenação) registra a OB: as parcelas do lote passam a pagas.
CREATE OR REPLACE FUNCTION public.bolsa_registrar_pagamento(p_lote_id uuid, p_ob_numero text, p_pago_em date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lote public.bolsa_lotes_pagamento%ROWTYPE;
  v_pagas integer;
BEGIN
  SELECT * INTO v_lote FROM public.bolsa_lotes_pagamento WHERE id = p_lote_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    public.is_superadmin_jwt()
    OR (
      v_lote.org_id = public.current_user_org_id()
      AND v_lote.campus_uasg = public.current_user_campus_uasg()
      AND (public.bolsa_eh_cofin() OR public.bolsa_eh_coordenacao(NULL))
    )
  ) THEN
    RAISE EXCEPTION 'Sem permissão para registrar o pagamento deste lote.' USING ERRCODE = '42501';
  END IF;
  IF v_lote.situacao NOT IN ('aberto', 'enviado_cofin') THEN
    RAISE EXCEPTION 'O lote não aceita registro de pagamento nesta situação (%).', v_lote.situacao USING ERRCODE = '22023';
  END IF;
  IF coalesce(btrim(p_ob_numero), '') = '' OR p_pago_em IS NULL THEN
    RAISE EXCEPTION 'Informe o número da OB e a data do pagamento.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.bolsa_parcelas
  SET situacao = 'paga', ob_numero = btrim(p_ob_numero), pago_em = p_pago_em
  WHERE lote_id = p_lote_id AND situacao = 'em_processo';
  GET DIAGNOSTICS v_pagas = ROW_COUNT;

  UPDATE public.bolsa_lotes_pagamento
  SET situacao = 'pago', ob_numero = btrim(p_ob_numero), pago_em = p_pago_em
  WHERE id = p_lote_id;

  INSERT INTO public.bolsa_eventos (lote_id, tipo, autor, detalhes)
  VALUES (p_lote_id, 'pagamento_registrado', (SELECT auth.uid()),
    jsonb_build_object('ob', btrim(p_ob_numero), 'pago_em', p_pago_em, 'parcelas', v_pagas));

  RETURN v_pagas;
END;
$$;

-- Abre o mês de um projeto e copia a lista de documentos do projeto.
CREATE OR REPLACE FUNCTION public.bolsa_abrir_competencia(p_projeto_id uuid, p_ano integer, p_mes integer, p_prazo date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.bolsa_pode_gerir_projeto(p_projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto abre o mês.' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO v_id FROM public.bolsa_competencias WHERE projeto_id = p_projeto_id AND ano = p_ano AND mes = p_mes;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.bolsa_competencias (projeto_id, org_id, campus_uasg, ano, mes, prazo)
  SELECT p.id, p.org_id, p.campus_uasg, p_ano, p_mes, p_prazo FROM public.bolsa_projetos p WHERE p.id = p_projeto_id
  RETURNING id INTO v_id;

  INSERT INTO public.bolsa_competencia_documentos (competencia_id, projeto_id, modelo_id, titulo, instrucoes, obrigatorio, anexar_no_suap, ordem)
  SELECT v_id, m.projeto_id, m.id, m.titulo, m.instrucoes, m.obrigatorio, m.anexar_no_suap, m.ordem
  FROM public.bolsa_projeto_documentos_modelo m
  WHERE m.projeto_id = p_projeto_id;

  INSERT INTO public.bolsa_eventos (projeto_id, competencia_id, tipo, autor, detalhes)
  VALUES (p_projeto_id, v_id, 'mes_aberto', (SELECT auth.uid()), jsonb_build_object('ano', p_ano, 'mes', p_mes));
  RETURN v_id;
END;
$$;

-- Refaz as parcelas previstas de um bolsista a partir do valor, da quantidade e do mês de início.
-- Parcelas liberadas, em processo ou pagas ficam como estão e ocupam o seu mês.
CREATE OR REPLACE FUNCTION public.bolsa_gerar_parcelas(p_bolsista_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b public.bolsa_bolsistas%ROWTYPE;
  v_i integer;
  v_ano integer;
  v_mes integer;
  v_numero integer;
  v_ocupadas integer;
  v_criadas integer := 0;
BEGIN
  SELECT * INTO v_b FROM public.bolsa_bolsistas WHERE id = p_bolsista_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bolsista não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_b.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto altera as parcelas.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND situacao = 'prevista';

  IF NOT v_b.recebe_bolsa OR v_b.situacao <> 'ativo' OR v_b.numero_parcelas = 0 OR v_b.inicio_ano IS NULL OR v_b.inicio_mes IS NULL THEN
    RETURN 0;
  END IF;

  SELECT count(*) INTO v_ocupadas
  FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id AND situacao <> 'cancelada';
  SELECT coalesce(max(numero), 0) INTO v_numero FROM public.bolsa_parcelas WHERE bolsista_id = p_bolsista_id;

  v_i := 0;
  WHILE v_ocupadas + v_criadas < v_b.numero_parcelas AND v_i < 120 LOOP
    v_ano := v_b.inicio_ano + ((v_b.inicio_mes - 1 + v_i) / 12);
    v_mes := ((v_b.inicio_mes - 1 + v_i) % 12) + 1;
    IF NOT EXISTS (
      SELECT 1 FROM public.bolsa_parcelas
      WHERE bolsista_id = p_bolsista_id AND ano = v_ano AND mes = v_mes AND situacao <> 'cancelada'
    ) THEN
      v_numero := v_numero + 1;
      INSERT INTO public.bolsa_parcelas (bolsista_id, projeto_id, numero, ano, mes, valor)
      VALUES (p_bolsista_id, v_b.projeto_id, v_numero, v_ano, v_mes, v_b.valor_mensal);
      v_criadas := v_criadas + 1;
    END IF;
    v_i := v_i + 1;
  END LOOP;

  RETURN v_criadas;
END;
$$;

-- Cancela uma parcela prevista ou liberada: o valor volta ao saldo do projeto.
CREATE OR REPLACE FUNCTION public.bolsa_cancelar_parcela(p_parcela_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p public.bolsa_parcelas%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.bolsa_parcelas WHERE id = p_parcela_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parcela não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.bolsa_pode_gerir_projeto(v_p.projeto_id) THEN
    RAISE EXCEPTION 'Só a coordenação do projeto cancela parcelas.' USING ERRCODE = '42501';
  END IF;
  IF v_p.situacao NOT IN ('prevista', 'liberada') THEN
    RAISE EXCEPTION 'Só parcela prevista ou liberada pode ser cancelada.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.bolsa_parcelas SET situacao = 'cancelada' WHERE id = p_parcela_id;
  INSERT INTO public.bolsa_eventos (projeto_id, tipo, autor, detalhes)
  VALUES (v_p.projeto_id, 'parcela_cancelada', (SELECT auth.uid()),
    jsonb_build_object('parcela_id', p_parcela_id, 'ano', v_p.ano, 'mes', v_p.mes, 'valor', v_p.valor));
END;
$$;

-- Limpeza dos PDFs vencidos (só service_role, chamada pela função cleanup-bolsas-pdfs).
CREATE OR REPLACE FUNCTION public.bolsa_pdfs_vencidos(p_limit integer DEFAULT 100)
RETURNS TABLE (id uuid, storage_path text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.id, d.storage_path
  FROM public.bolsa_competencia_documentos d
  WHERE d.apagado_em IS NULL
    AND d.storage_path IS NOT NULL
    AND d.apagar_em IS NOT NULL
    AND d.apagar_em <= now()
  ORDER BY d.apagar_em
  LIMIT greatest(1, least(coalesce(p_limit, 100), 500));
$$;

CREATE OR REPLACE FUNCTION public.bolsa_marcar_pdf_apagado(p_documento_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.bolsa_competencia_documentos SET apagado_em = now() WHERE id = p_documento_id AND apagado_em IS NULL;
$$;

REVOKE ALL ON FUNCTION public.bolsa_bolsistas_resumo(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_abrir_competencia(uuid, integer, integer, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_gerar_parcelas(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_cancelar_parcela(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_registrar_documento(uuid, text, text, bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_enviar_competencia(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_aprovar_competencia(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_criar_lote(uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_enviar_lote_cofin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_cancelar_lote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_registrar_pagamento(uuid, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bolsa_pdfs_vencidos(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bolsa_marcar_pdf_apagado(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_bolsistas_resumo(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_abrir_competencia(uuid, integer, integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_gerar_parcelas(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_cancelar_parcela(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_registrar_documento(uuid, text, text, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_enviar_competencia(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_aprovar_competencia(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_criar_lote(uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_enviar_lote_cofin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_cancelar_lote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_registrar_pagamento(uuid, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bolsa_pdfs_vencidos(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.bolsa_marcar_pdf_apagado(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Telas, grupos e permissões padrão
-- ---------------------------------------------------------------------------
INSERT INTO public.user_groups (slug, name, description)
VALUES
  ('coordenacao-bolsas', 'Coordenação de bolsas (todos os tipos)', 'Cadastra projetos de bolsa, avalia a documentação do mês e monta os lotes de pagamento de ensino, pesquisa e extensão.'),
  ('coordenacao-bolsas-ensino', 'Coordenação de bolsas de ensino', 'Coordena os projetos de bolsa de ensino do campus.'),
  ('coordenacao-bolsas-pesquisa', 'Coordenação de bolsas de pesquisa', 'Coordena os projetos de bolsa de pesquisa do campus.'),
  ('coordenacao-bolsas-extensao', 'Coordenação de bolsas de extensão', 'Coordena os projetos de bolsa de extensão do campus.')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.app_screens (id, screen_group_id, name, path, sort_order, is_admin_only, is_active)
VALUES
  ('bolsas', 'projetos', 'Bolsas', '/bolsas', 20, false, true),
  ('bolsas-lotes', 'projetos', 'Lotes de pagamento de bolsas', '/bolsas/lotes', 21, false, true),
  ('bolsas-orientador', 'projetos', 'Meus projetos de bolsa', '/bolsas/orientador', 22, false, true)
ON CONFLICT (id) DO UPDATE SET
  screen_group_id = EXCLUDED.screen_group_id,
  name = EXCLUDED.name,
  path = EXCLUDED.path,
  sort_order = EXCLUDED.sort_order,
  is_admin_only = EXCLUDED.is_admin_only,
  is_active = EXCLUDED.is_active;

INSERT INTO public.org_module_permissions (org_id, screen_id, can_access)
SELECT o.id, s.screen_id, true
FROM public.orgs o
CROSS JOIN (VALUES ('bolsas'), ('bolsas-lotes'), ('bolsas-orientador')) AS s(screen_id)
ON CONFLICT (org_id, screen_id) DO NOTHING;

INSERT INTO public.user_group_screen_permissions (group_id, screen_id, can_access)
SELECT g.id, s.screen_id, true
FROM public.user_groups g
CROSS JOIN (VALUES ('bolsas'), ('bolsas-lotes')) AS s(screen_id)
WHERE g.slug IN ('coordenacao-bolsas', 'coordenacao-bolsas-ensino', 'coordenacao-bolsas-pesquisa', 'coordenacao-bolsas-extensao')
ON CONFLICT (group_id, screen_id) DO UPDATE SET can_access = true, updated_at = now();

INSERT INTO public.user_group_screen_permissions (group_id, screen_id, can_access)
SELECT g.id, 'bolsas-lotes', true
FROM public.user_groups g
WHERE g.slug = 'cofinc'
ON CONFLICT (group_id, screen_id) DO UPDATE SET can_access = true, updated_at = now();
