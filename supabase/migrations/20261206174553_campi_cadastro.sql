-- Cadastro dos campi do IFRN para documentos (minuta de contrato, minuta de ata...): CNPJ da filial
-- na Receita e endereço. Uma linha por UASG de licitacoes_pncp_uasgs.
-- Os CNPJs abaixo vieram de consulta pública (Receita Federal, via sites de consulta de CNPJ);
-- o endereço é preenchido pela tela do SIAGES ("Atualizar pela Receita", BrasilAPI) por um superadmin.
CREATE TABLE public.campi_cadastro (
  codigo_uasg text PRIMARY KEY REFERENCES public.licitacoes_pncp_uasgs(codigo_uasg) ON DELETE CASCADE,
  nome text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 120),
  cnpj text CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'),
  nome_receita text,
  logradouro text,
  numero text,
  complemento text,
  bairro text,
  municipio text,
  uf text CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
  cep text CHECK (cep IS NULL OR cep ~ '^[0-9]{8}$'),
  telefone text,
  email text,
  situacao_cadastral text,
  fonte text,
  atualizado_receita_em timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX campi_cadastro_cnpj_idx ON public.campi_cadastro (cnpj) WHERE cnpj IS NOT NULL;

ALTER TABLE public.campi_cadastro ENABLE ROW LEVEL SECURITY;
CREATE POLICY campi_cadastro_select ON public.campi_cadastro FOR SELECT TO authenticated USING (true);
CREATE POLICY campi_cadastro_write ON public.campi_cadastro FOR ALL TO authenticated
  USING ((SELECT public.is_superadmin_jwt())) WITH CHECK ((SELECT public.is_superadmin_jwt()));

REVOKE ALL ON public.campi_cadastro FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campi_cadastro TO authenticated;
GRANT ALL ON public.campi_cadastro TO service_role;

CREATE FUNCTION public.stamp_campi_cadastro() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER campi_cadastro_stamp BEFORE INSERT OR UPDATE ON public.campi_cadastro
  FOR EACH ROW EXECUTE FUNCTION public.stamp_campi_cadastro();

-- Todos os campi da lista interna; CNPJ só onde a filial foi confirmada em consulta pública.
INSERT INTO public.campi_cadastro (codigo_uasg, nome, cnpj, municipio, uf, fonte)
SELECT v.codigo_uasg, v.nome, v.cnpj, v.municipio, 'RN',
       CASE WHEN v.cnpj IS NULL THEN NULL ELSE 'consulta pública de CNPJ (Receita Federal), 06/12/2026' END
FROM (VALUES
  ('158155', 'Reitoria', '10877412000168', 'Natal'),
  ('158372', 'Campus Santa Cruz', '10877412000249', 'Santa Cruz'),
  ('158367', 'Campus Ipanguaçu', '10877412000320', 'Ipanguaçu'),
  ('158365', 'Campus Mossoró', '10877412000400', 'Mossoró'),
  ('158371', 'Campus Apodi', '10877412000591', 'Apodi'),
  ('158374', 'Campus Pau dos Ferros', '10877412000672', 'Pau dos Ferros'),
  ('158375', 'Campus Macau', '10877412000753', 'Macau'),
  ('158368', 'Campus Natal-Zona Norte', '10877412000915', 'Natal'),
  ('158369', 'Campus Natal-Central', '10877412001059', 'Natal'),
  ('158366', 'Campus Currais Novos', '10877412001130', 'Currais Novos'),
  ('158370', 'Campus Caicó', '10877412001210', 'Caicó'),
  ('152711', 'Campus Natal-Cidade Alta', '10877412001300', 'Natal'),
  ('152756', 'Campus Parnamirim', '10877412001482', 'Parnamirim'),
  ('152757', 'Campus Nova Cruz', '10877412001563', 'Nova Cruz'),
  ('154582', 'Campus São Gonçalo do Amarante', '10877412001644', 'São Gonçalo do Amarante'),
  ('154840', 'Campus São Paulo do Potengi', '10877412001725', 'São Paulo do Potengi'),
  ('154839', 'Campus Canguaretama', '10877412001806', 'Canguaretama'),
  ('154838', 'Campus Ceará-Mirim', '10877412001997', 'Ceará-Mirim'),
  ('158887', 'Campus Lajes', '10877412002020', 'Lajes'),
  ('158373', 'Campus João Câmara', NULL, 'João Câmara'),
  ('158882', 'Campus Avançado Parelhas', NULL, 'Parelhas'),
  ('158896', 'Campus Avançado Touros', NULL, 'Touros'),
  ('158897', 'Campus Avançado São Miguel', NULL, 'São Miguel'),
  ('158898', 'Campus Avançado Umarizal', NULL, 'Umarizal')
) AS v(codigo_uasg, nome, cnpj, municipio)
WHERE EXISTS (SELECT 1 FROM public.licitacoes_pncp_uasgs u WHERE u.codigo_uasg = v.codigo_uasg)
ON CONFLICT (codigo_uasg) DO NOTHING;
