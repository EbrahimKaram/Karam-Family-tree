-- Add an admin role and restrict sensitive person columns to admin-only RPCs.

alter type public.app_role add value if not exists 'admin';

create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role::text = 'admin'
  );
$$;

create or replace function public.is_editor()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role::text in ('editor', 'admin')
  );
$$;

create or replace function public.can_view_family()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role::text in ('viewer', 'editor', 'admin')
  );
$$;

drop policy if exists roles_read_own on public.user_roles;
create policy roles_read_own on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists roles_write on public.user_roles;
create policy roles_write on public.user_roles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists pending_guests_manage on public.pending_guests;
create policy pending_guests_manage on public.pending_guests
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.people from anon;
revoke all on public.people from authenticated;

grant select (
  id, first_name, last_name, first_name_ar, last_name_ar,
  maiden_name, maiden_name_ar, father_id, mother_id, gender, birthday,
  notes, photo_url
) on public.people to authenticated;

grant insert (
  id, first_name, last_name, first_name_ar, last_name_ar,
  maiden_name, maiden_name_ar, father_id, mother_id, gender, birthday,
  notes, photo_url
) on public.people to authenticated;

grant update (
  id, first_name, last_name, first_name_ar, last_name_ar,
  maiden_name, maiden_name_ar, father_id, mother_id, gender, birthday,
  notes, photo_url
) on public.people to authenticated;

grant delete on public.people to authenticated;

create or replace function public.get_person_admin_fields()
returns table (
  id text,
  religion text,
  national_id text,
  registration text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise insufficient_privilege using message = 'Admin role required';
  end if;

  return query
  select people.id, people.religion, people.national_id, people.registration
  from public.people
  order by people.id;
end;
$$;

revoke all on function public.get_person_admin_fields() from public, anon;
grant execute on function public.get_person_admin_fields() to authenticated;

create or replace function public.save_person_admin_fields(fields jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  field jsonb;
begin
  if not public.is_admin() then
    raise insufficient_privilege using message = 'Admin role required';
  end if;
  if jsonb_typeof(fields) is distinct from 'array' then
    raise invalid_parameter_value using message = 'fields must be a JSON array';
  end if;

  for field in select value from jsonb_array_elements(fields)
  loop
    update public.people
    set religion = coalesce(field ->> 'religion', ''),
        national_id = coalesce(field ->> 'national_id', ''),
        registration = coalesce(field ->> 'registration', '')
    where people.id = field ->> 'id';

    if not found then
      raise foreign_key_violation using message = 'Person not found';
    end if;
  end loop;
end;
$$;

revoke all on function public.save_person_admin_fields(jsonb) from public, anon;
grant execute on function public.save_person_admin_fields(jsonb) to authenticated;
