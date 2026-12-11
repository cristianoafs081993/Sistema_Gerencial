-- PROAD (campus dos dados = Reitoria, UG 158155) consulta a Documentação IMR dos campi.
-- Só leitura: as policies de escrita continuam presas ao campus salvo do usuário.
-- O SIAGES abre a consulta a partir do painel do campus (CampusConsultaProvider).

CREATE OR REPLACE FUNCTION public.is_proad_scope_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.current_user_campus_uasg() = '158155';
$$;

REVOKE ALL ON FUNCTION public.is_proad_scope_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_proad_scope_user() TO authenticated;

DROP POLICY IF EXISTS imr_contratos_proad_select ON public.imr_contratos;
CREATE POLICY imr_contratos_proad_select ON public.imr_contratos
  FOR SELECT TO authenticated
  USING (org_id = public.current_user_org_id() AND public.is_proad_scope_user());

DROP POLICY IF EXISTS imr_competencias_proad_select ON public.imr_competencias;
CREATE POLICY imr_competencias_proad_select ON public.imr_competencias
  FOR SELECT TO authenticated
  USING (org_id = public.current_user_org_id() AND public.is_proad_scope_user());

DROP POLICY IF EXISTS imr_competencia_documentos_proad_select ON public.imr_competencia_documentos;
CREATE POLICY imr_competencia_documentos_proad_select ON public.imr_competencia_documentos
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.imr_competencias comp
    WHERE comp.id = imr_competencia_documentos.competencia_id
      AND comp.org_id = public.current_user_org_id()
      AND public.is_proad_scope_user()
  ));

DROP POLICY IF EXISTS imr_contrato_itens_padrao_proad_select ON public.imr_contrato_itens_padrao;
CREATE POLICY imr_contrato_itens_padrao_proad_select ON public.imr_contrato_itens_padrao
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.imr_contratos c
    WHERE c.id = imr_contrato_itens_padrao.imr_contrato_id
      AND c.org_id = public.current_user_org_id()
      AND public.is_proad_scope_user()
  ));

DROP POLICY IF EXISTS imr_documento_eventos_proad_select ON public.imr_documento_eventos;
CREATE POLICY imr_documento_eventos_proad_select ON public.imr_documento_eventos
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.imr_competencias comp
    WHERE comp.id = imr_documento_eventos.competencia_id
      AND comp.org_id = public.current_user_org_id()
      AND public.is_proad_scope_user()
  ));
