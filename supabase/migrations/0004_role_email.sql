-- Show each user's email next to their role in the Supabase Table Editor.
-- The column is a copy of auth.users.email; triggers keep it accurate.

alter table public.user_roles add column if not exists email text;

-- Always derived from user_id, so manual edits to the column are overwritten.
create or replace function public.set_user_role_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select email into new.email from auth.users where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists user_roles_set_email on public.user_roles;
create trigger user_roles_set_email
  before insert or update on public.user_roles
  for each row execute function public.set_user_role_email();

create or replace function public.sync_user_role_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.user_roles set email = new.email where user_id = new.id;
  return new;
end;
$$;

drop trigger if exists auth_users_sync_role_email on auth.users;
create trigger auth_users_sync_role_email
  after update of email on auth.users
  for each row execute function public.sync_user_role_email();

-- Backfill existing rows.
update public.user_roles r set email = u.email
from auth.users u
where u.id = r.user_id;
