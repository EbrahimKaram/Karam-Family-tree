-- Make user_roles.role an enum so the Supabase Table Editor offers a dropdown.

do $$
begin
  create type public.app_role as enum ('viewer', 'editor');
exception
  when duplicate_object then null;
end $$;

-- The enum replaces the text check constraint.
alter table public.user_roles drop constraint if exists user_roles_role_check;

alter table public.user_roles
  alter column role type public.app_role using role::text::public.app_role;
