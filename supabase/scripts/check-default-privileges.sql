-- Checks 20261208120000_default_function_privileges.sql: a function created
-- after it must not be executable by the API roles.
--
-- Run as postgres (the role that runs migrations), e.g. in the SQL editor.
-- It creates a scratch function, reads its privileges and rolls back, so
-- nothing is left behind.
--
-- Expected after the migration:   anon = false, authenticated = false, service_role = true
-- Before it (the defect):         anon = true,  authenticated = true,  acl = null

begin;

create function public.default_privilege_probe() returns integer
language sql
set search_path = ''
as $$ select 1 $$;

select
  has_function_privilege('anon', 'public.default_privilege_probe()', 'execute') as anon,
  has_function_privilege('authenticated', 'public.default_privilege_probe()', 'execute') as authenticated,
  has_function_privilege('service_role', 'public.default_privilege_probe()', 'execute') as service_role,
  (select proacl from pg_proc where oid = 'public.default_privilege_probe()'::regprocedure) as acl;

rollback;
