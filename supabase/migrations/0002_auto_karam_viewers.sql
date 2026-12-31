-- Automatically grant viewer access to Google users whose full name ends in
-- Karam. Editors are never downgraded by this migration or trigger.
-- Supabase does not store Google's family_name claim, only the full name.

create or replace function public.has_karam_last_name(meta jsonb)
returns boolean language sql immutable as $$
  select lower(coalesce(meta ->> 'full_name', meta ->> 'name', '')) ~ '(^|\s)karam\s*$';
$$;

create or replace function public.can_view_family()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role in ('viewer', 'editor')
  );
$$;

create or replace function public.grant_karam_viewer()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', '') = 'google'
    and public.has_karam_last_name(new.raw_user_meta_data) then
    insert into public.user_roles (user_id, role)
    values (new.id, 'viewer')
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists auth_users_grant_karam_viewer on auth.users;
create trigger auth_users_grant_karam_viewer
  after insert on auth.users
  for each row execute function public.grant_karam_viewer();

insert into public.user_roles (user_id, role)
select id, 'viewer'
from auth.users
where coalesce(raw_app_meta_data ->> 'provider', '') = 'google'
  and public.has_karam_last_name(raw_user_meta_data)
on conflict (user_id) do nothing;

drop policy if exists people_read on public.people;
create policy people_read on public.people
  for select to authenticated
  using (public.can_view_family());

drop policy if exists marriages_read on public.marriages;
create policy marriages_read on public.marriages
  for select to authenticated
  using (public.can_view_family());

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'person-photos'
    and public.can_view_family()
  );
