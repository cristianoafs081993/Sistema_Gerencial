-- Politicas de RLS que chamam auth.uid()/auth.jwt()/auth.role()/auth.email()/current_setting()
-- fora de (select ...). Precisa voltar VAZIA. So leitura: rode no SQL Editor ou pelo MCP do Supabase
-- depois de aplicar migrations. Regra em docs/database/SCHEMA_OVERVIEW.md
-- (secao "RLS: auth() sempre dentro de select").
--
-- Conta as chamadas e as chamadas precedidas de "select"; se houver mais chamadas, alguma esta solta.
-- Olha o schema public, o mesmo do advisor auth_rls_initplan. Para ver as politicas dos buckets
-- (storage.objects), troque por schemaname in ('public', 'storage'): em 08/12/2026 havia 12 delas
-- com auth.uid() solto, criadas antes da regra e fora do advisor.
with policies as (
  select schemaname, tablename, policyname, cmd,
         coalesce(qual, '') || ' ' || coalesce(with_check, '') as expr
  from pg_policies
  where schemaname = 'public'
)
select schemaname, tablename, policyname, cmd,
       regexp_count(expr, '(auth\.(uid|jwt|role|email)\(\)|current_setting\()', 1, 'i') as chamadas,
       regexp_count(expr, 'select\s+(auth\.(uid|jwt|role|email)\(\)|current_setting\()', 1, 'i') as com_select
from policies
where regexp_count(expr, '(auth\.(uid|jwt|role|email)\(\)|current_setting\()', 1, 'i')
    > regexp_count(expr, 'select\s+(auth\.(uid|jwt|role|email)\(\)|current_setting\()', 1, 'i')
order by schemaname, tablename, policyname;
