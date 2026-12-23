-- Quem assina os contratos pelo campus e a vara da Justiça Federal do foro, para a minuta de contrato
-- (modelos da AGU nov/2026). O modelo novo identifica o signatário pelo nome e pelo CPF descaracterizado
-- (Parecer nº 00009/2026/CNLCA/CGU/AGU): só a forma com os três primeiros e os dois últimos dígitos ocultos
-- (XXX.456.789-XX) é gravada. Escrita continua só para superadmin (políticas de campi_cadastro).
ALTER TABLE public.campi_cadastro
  ADD COLUMN signatario_nome text CHECK (signatario_nome IS NULL OR char_length(btrim(signatario_nome)) BETWEEN 1 AND 160),
  ADD COLUMN signatario_cargo text CHECK (signatario_cargo IS NULL OR char_length(btrim(signatario_cargo)) BETWEEN 1 AND 160),
  ADD COLUMN signatario_portaria text CHECK (signatario_portaria IS NULL OR char_length(btrim(signatario_portaria)) BETWEEN 1 AND 160),
  ADD COLUMN signatario_portaria_data date,
  ADD COLUMN signatario_dou_data date,
  ADD COLUMN signatario_cpf text CHECK (signatario_cpf IS NULL OR signatario_cpf ~ '^XXX\.[0-9]{3}\.[0-9]{3}-XX$'),
  ADD COLUMN foro_justica_federal text CHECK (foro_justica_federal IS NULL OR char_length(btrim(foro_justica_federal)) BETWEEN 1 AND 80);

COMMENT ON COLUMN public.campi_cadastro.signatario_portaria IS 'Número da portaria de nomeação, ex.: 1.234/2024-RE/IFRN';
COMMENT ON COLUMN public.campi_cadastro.signatario_cpf IS 'CPF descaracterizado (XXX.456.789-XX); o CPF completo não é gravado';
COMMENT ON COLUMN public.campi_cadastro.foro_justica_federal IS 'Cidade da vara (subseção) da Justiça Federal no RN eleita no foro dos contratos';
