-- Registra a tela de acompanhamento de IRPs (/irps) no modulo Licitacoes
-- e herda as permissoes de orgao e grupos da tela atas-registro-precos.

insert into public.app_screens (id, screen_group_id, name, path, sort_order, is_admin_only, is_active)
values ('irps', 'licitacoes', 'IRPs', '/irps', 15, false, true)
on conflict (id) do update
set
  screen_group_id = excluded.screen_group_id,
  name = excluded.name,
  path = excluded.path,
  sort_order = excluded.sort_order,
  is_admin_only = excluded.is_admin_only,
  is_active = excluded.is_active;

insert into public.org_module_permissions (org_id, screen_id, can_access)
select org_id, 'irps', can_access
from public.org_module_permissions
where screen_id = 'atas-registro-precos'
on conflict (org_id, screen_id) do nothing;

insert into public.user_group_screen_permissions (group_id, screen_id, can_access)
select group_id, 'irps', can_access
from public.user_group_screen_permissions
where screen_id = 'atas-registro-precos'
on conflict (group_id, screen_id) do nothing;
