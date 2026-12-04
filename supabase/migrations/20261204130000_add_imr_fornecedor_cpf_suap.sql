-- =============================================================================
-- Documentacao Mensal IMR: autorizacao de login via SUAP por CPF ou matricula
-- Permite que o dono/socio, preposto ou usuario autorizado da contratada entre
-- pelo SUAP usando CPF (11 digitos) ou matricula/identificacao SUAP cadastrada
-- em imr_contratos.fornecedor_cpfs_autorizados.
-- =============================================================================

ALTER TABLE public.imr_contratos
  ADD COLUMN IF NOT EXISTS fornecedor_cpfs_autorizados TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

CREATE INDEX IF NOT EXISTS imr_contratos_cpfs_autorizados_gin_idx
  ON public.imr_contratos USING GIN (fornecedor_cpfs_autorizados);

COMMENT ON COLUMN public.imr_contratos.fornecedor_cpfs_autorizados IS
  'Lista normalizada de CPFs (somente digitos) ou matriculas SUAP autorizadas a acessar o Portal do Fornecedor IMR deste contrato via login OAuth SUAP.';
