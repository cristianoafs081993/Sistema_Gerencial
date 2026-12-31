-- Registra a tela de Contratações Diretas & Controle de Fracionamento (/contratacoes-diretas)
-- no módulo Licitações e herda as permissões de órgão e grupos de licitacoes-pregoes.

insert into public.app_screens (id, screen_group_id, name, path, sort_order, is_admin_only, is_active)
values ('contratacoes-diretas', 'licitacoes', 'Contratações Diretas', '/contratacoes-diretas', 12, false, true)
on conflict (id) do update
set
  screen_group_id = excluded.screen_group_id,
  name = excluded.name,
  path = excluded.path,
  sort_order = excluded.sort_order,
  is_admin_only = excluded.is_admin_only,
  is_active = excluded.is_active;

insert into public.org_module_permissions (org_id, screen_id, can_access)
select org_id, 'contratacoes-diretas', can_access
from public.org_module_permissions
where screen_id = 'licitacoes-pregoes'
on conflict (org_id, screen_id) do nothing;

insert into public.user_group_screen_permissions (group_id, screen_id, can_access)
select group_id, 'contratacoes-diretas', can_access
from public.user_group_screen_permissions
where screen_id = 'licitacoes-pregoes'
on conflict (group_id, screen_id) do nothing;
