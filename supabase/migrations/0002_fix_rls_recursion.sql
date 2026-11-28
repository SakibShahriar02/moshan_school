-- 0002_fix_rls_recursion.sql
-- Bug: app_user_role() read user_roles with plain (invoker) rights, but
-- user_roles has RLS, and its policies call is_admin() -> app_user_role() ->
-- user_roles again. Every policy evaluation recursed until Postgres raised
-- "stack depth limit exceeded" (54001), so admin reads/writes failed and
-- every page in the app showed loading failed / data would not save.
-- Fix: make the three role helpers SECURITY DEFINER so the single
-- user_roles lookup bypasses RLS (it only returns the caller's own role),
-- breaking the recursion. Policies themselves are unchanged.

create or replace function app_user_role() returns text
language sql stable security definer
set search_path = public
as $$ select role from user_roles where user_id = auth.uid() limit 1 $$;

create or replace function is_admin() returns boolean
language sql stable security definer
set search_path = public
as $$ select app_user_role() = 'admin' $$;

create or replace function is_head_teacher() returns boolean
language sql stable security definer
set search_path = public
as $$ select app_user_role() = 'head_teacher' $$;
