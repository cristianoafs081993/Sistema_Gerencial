-- Módulo Bolsas: corrige a criação de projeto ("não foi possível salvar o projeto").
-- A regra de leitura de bolsa_projetos consultava a própria tabela pelo id; no INSERT ... RETURNING
-- a linha nova ainda não aparece nessa consulta e o Postgres recusava o retorno.
-- Agora a regra olha as colunas da própria linha. Mesmo alcance de antes:
-- coordenação do tipo e COFIN do campus, orientador do projeto e superadmin.
CREATE OR REPLACE FUNCTION public.bolsa_minha_matricula()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT nullif(up.suap_matricula, '') FROM public.user_profiles up WHERE up.user_id = (SELECT auth.uid());
$$;

REVOKE ALL ON FUNCTION public.bolsa_minha_matricula() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bolsa_minha_matricula() TO authenticated;

DROP POLICY IF EXISTS bolsa_projetos_select ON public.bolsa_projetos;
CREATE POLICY bolsa_projetos_select ON public.bolsa_projetos FOR SELECT TO authenticated
  USING (
    public.is_superadmin_jwt()
    OR orientador_user_id = (SELECT auth.uid())
    OR (orientador_matricula <> '' AND orientador_matricula = (SELECT public.bolsa_minha_matricula()))
    OR (
      org_id = public.current_user_org_id()
      AND campus_uasg = public.current_user_campus_uasg()
      AND (public.bolsa_eh_coordenacao(tipo) OR public.bolsa_eh_cofin())
    )
  );
