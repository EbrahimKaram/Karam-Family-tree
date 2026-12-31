-- Pre-authorize guests by email before their first Google sign-in.
-- Only editors can manage this table.

create table if not exists public.pending_guests (
  email text primary key,
  role public.app_role not null default 'viewer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email = lower(btrim(email)) and email <> '')
);

alter table public.pending_guests enable row level security;

drop policy if exists pending_guests_manage on public.pending_guests;
create policy pending_guests_manage on public.pending_guests
  for all to authenticated
  using (public.is_editor())
  with check (public.is_editor());

create or replace function public.normalize_pending_guest()
returns trigger language plpgsql as $$
begin
  new.email := lower(btrim(new.email));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pending_guests_normalize on public.pending_guests;
create trigger pending_guests_normalize
  before insert or update on public.pending_guests
  for each row execute function public.normalize_pending_guest();

create or replace function public.grant_pending_guest_on_auth()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', '') = 'google'
    and new.email is not null then
    insert into public.user_roles (user_id, role)
    select new.id, guest.role
    from public.pending_guests guest
    where guest.email = lower(btrim(new.email))
    on conflict (user_id) do update
    set role = excluded.role;
  end if;

  return new;
end;
$$;

drop trigger if exists auth_users_grant_pending_guest on auth.users;
create trigger auth_users_grant_pending_guest
  after insert on auth.users
  for each row execute function public.grant_pending_guest_on_auth();

create or replace function public.sync_existing_pending_guest()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.user_roles (user_id, role)
  select users.id, new.role
  from auth.users users
  where coalesce(users.raw_app_meta_data ->> 'provider', '') = 'google'
    and users.email is not null
    and lower(btrim(users.email)) = new.email
  on conflict (user_id) do update
  set role = excluded.role;

  return new;
end;
$$;

drop trigger if exists pending_guests_sync_existing on public.pending_guests;
create trigger pending_guests_sync_existing
  after insert or update of email, role on public.pending_guests
  for each row execute function public.sync_existing_pending_guest();
