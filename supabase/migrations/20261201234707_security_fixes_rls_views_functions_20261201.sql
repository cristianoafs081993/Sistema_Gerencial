alter table public.pf_solicitacao                 enable row level security;
alter table public.pf_aprovacao                   enable row level security;
alter table public.pf_liberacao                   enable row level security;
alter table public.descentralizacoes_conta_saldos enable row level security;
alter table public.dimensoes                enable row level security;
alter table public.naturezas_despesa        enable row level security;
alter table public.origens_recurso          enable row level security;
alter table public.pf_fonte_recurso         enable row level security;
alter table public.transparencia_documentos enable row level security;
create policy dimensoes_select_auth on public.dimensoes
  for select to authenticated using (true);
create policy dimensoes_write_superadmin on public.dimensoes
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());
create policy naturezas_despesa_select_auth on public.naturezas_despesa
  for select to authenticated using (true);
create policy naturezas_despesa_write_superadmin on public.naturezas_despesa
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());
create policy origens_recurso_select_auth on public.origens_recurso
  for select to authenticated using (true);
create policy origens_recurso_write_superadmin on public.origens_recurso
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());
create policy pf_fonte_recurso_select_auth on public.pf_fonte_recurso
  for select to authenticated using (true);
create policy pf_fonte_recurso_write_superadmin on public.pf_fonte_recurso
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());
create policy transparencia_documentos_select_auth on public.transparencia_documentos
  for select to authenticated using (true);
create policy transparencia_documentos_write_superadmin on public.transparencia_documentos
  for all to authenticated using (public.is_superadmin_jwt()) with check (public.is_superadmin_jwt());
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
drop policy "Leitura de terceirizados" on public.terceirizados;
create policy "Leitura de terceirizados" on public.terceirizados
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.check_user_can_manage_terceirizados((select auth.uid()))
  );
alter view public.vw_rastreabilidade_pf             set (security_invoker = on);
alter view public.vw_controle_pfs_pendentes         set (security_invoker = on);
alter view public.vw_documentos_pendentes_pagamento set (security_invoker = on);
alter view public.vw_conciliacao_documento_pf       set (security_invoker = on);
alter view public.vw_conciliacao_diaria_pf          set (security_invoker = on);
alter view public.atas_registro_precos_resumo       set (security_invoker = on);
revoke execute on function public.apply_suap_plan_snapshot(uuid) from public, anon;
revoke execute on function public.can_access_operational_entity(uuid, text[]) from public, anon;
revoke execute on function public.can_view_refeitorio_requisicoes() from public, anon;
revoke execute on function public.check_user_can_manage_terceirizados(uuid) from public, anon;
revoke execute on function public.check_user_is_manager(uuid) from public, anon;
revoke execute on function public.claim_process_extraction_job(uuid, integer, integer) from public, anon;
revoke execute on function public.current_user_campus_uasg() from public, anon;
revoke execute on function public.current_user_org_id() from public, anon;
revoke execute on function public.default_org_id() from public, anon;
revoke execute on function public.enqueue_process_extraction_job(uuid, text, text, jsonb, text, jsonb, jsonb) from public, anon;
revoke execute on function public.fn_empenho_saldo_disponivel(uuid) from public, anon;
revoke execute on function public.fn_handle_new_auth_user_sync() from public, anon;
revoke execute on function public.fn_sync_permission_user_id() from public, anon;
revoke execute on function public.fn_sync_terceirizado_user_id() from public, anon;
revoke execute on function public.get_storage_status() from public, anon;
revoke execute on function public.get_visible_user_photos(uuid[]) from public, anon;
revoke execute on function public.post_stock_movement(uuid, text, uuid, uuid, text, text, text, jsonb) from public, anon;
revoke execute on function public.save_requisicao_compra(jsonb, jsonb, uuid) from public, anon;
revoke execute on function public.set_my_photo_visibility(boolean) from public, anon;
revoke execute on function public.set_user_campus_uasg(text) from public, anon;
revoke execute on function public.trigger_ai_extraction() from public, anon;
revoke execute on function public.apply_suap_plan_snapshot(uuid) from authenticated;
revoke execute on function public.claim_process_extraction_job(uuid, integer, integer) from authenticated;
revoke execute on function public.enqueue_process_extraction_job(uuid, text, text, jsonb, text, jsonb, jsonb) from authenticated;
revoke execute on function public.fn_handle_new_auth_user_sync() from authenticated;
revoke execute on function public.fn_sync_permission_user_id() from authenticated;
revoke execute on function public.fn_sync_terceirizado_user_id() from authenticated;
revoke execute on function public.trigger_ai_extraction() from authenticated;;
