-- IMR: todos os itens passam a ser obrigatórios e o fornecedor pode indicar
-- que o documento de um item já foi enviado em outro item da mesma competência.

ALTER TABLE public.imr_competencia_documentos
  ADD COLUMN IF NOT EXISTS enviado_em_documento_id uuid
    REFERENCES public.imr_competencia_documentos(id) ON DELETE SET NULL;

ALTER TABLE public.imr_competencia_documentos
  DROP CONSTRAINT IF EXISTS imr_competencia_documentos_enviado_em_outro_chk;
ALTER TABLE public.imr_competencia_documentos
  ADD CONSTRAINT imr_competencia_documentos_enviado_em_outro_chk
    CHECK (enviado_em_documento_id IS NULL OR enviado_em_documento_id <> id);

UPDATE public.imr_contrato_itens_padrao SET obrigatorio = true WHERE obrigatorio IS DISTINCT FROM true;
UPDATE public.imr_competencia_documentos SET obrigatorio = true WHERE obrigatorio IS DISTINCT FROM true;

ALTER TABLE public.imr_contrato_itens_padrao ALTER COLUMN obrigatorio SET DEFAULT true;
ALTER TABLE public.imr_competencia_documentos ALTER COLUMN obrigatorio SET DEFAULT true;
