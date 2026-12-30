-- Karam Family Tree — initial schema.
--
-- Apply with `npx supabase db push` (linked project) or paste into the
-- Supabase dashboard SQL editor.
--
-- ID TYPE NOTE: the plan doc says uuid PKs, but the app's local seed data
-- uses stable text ids ('p1', 'm1', ...) that parent/marriage references
-- depend on. So PKs are `text default gen_random_uuid()::text`: existing
-- ids survive the first import untouched, new rows get uuids. If you
-- prefer strict uuids, change these columns to uuid + regenerate the seed.

-- ── tables ──────────────────────────────────────────────────────────────

create table if not exists people (
  id text primary key default gen_random_uuid()::text,
  national_id text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  first_name_ar text not null default '',
  last_name_ar text not null default '',
  father_id text references people (id) on delete set null,
  mother_id text references people (id) on delete set null,
  gender text not null default 'Male' check (gender in ('Male', 'Female')),
  birthday date,
  religion text not null default '',
  registration text not null default '',
  notes text not null default '',
  photo_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists marriages (
  id text primary key default gen_random_uuid()::text,
  person_a_id text not null references people (id) on delete cascade,
  person_b_id text not null references people (id) on delete cascade,
  marriage_date date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (person_a_id <> person_b_id)
);

create table if not exists user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id)
);

-- ── updated_at trigger ──────────────────────────────────────────────────

create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists people_touch on people;
create trigger people_touch
  before update on people for each row execute function touch_updated_at();

-- ── RLS ─────────────────────────────────────────────────────────────────
-- Authenticated users can READ everything (plan: view requires sign-in).
-- Writes require role = 'editor'. user_roles itself: anyone can read their
-- OWN row (needed to resolve their role); only editors can grant/revoke.

alter table people enable row level security;
alter table marriages enable row level security;
alter table user_roles enable row level security;

-- SECURITY DEFINER so the policy check itself bypasses RLS (avoids recursion).
create or replace function is_editor()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from user_roles where user_id = auth.uid() and role = 'editor'
  );
$$;

-- people
drop policy if exists people_read on people;
create policy people_read on people
  for select to authenticated using (true);

drop policy if exists people_write on people;
create policy people_write on people
  for all to authenticated using (is_editor()) with check (is_editor());

-- marriages
drop policy if exists marriages_read on marriages;
create policy marriages_read on marriages
  for select to authenticated using (true);

drop policy if exists marriages_write on marriages;
create policy marriages_write on marriages
  for all to authenticated using (is_editor()) with check (is_editor());

-- user_roles
drop policy if exists roles_read_own on user_roles;
create policy roles_read_own on user_roles
  for select to authenticated using (user_id = auth.uid() or is_editor());

drop policy if exists roles_write on user_roles;
create policy roles_write on user_roles
  for all to authenticated using (is_editor()) with check (is_editor());

-- ── Storage: person-photos bucket ───────────────────────────────────────
-- Photos at `{person_id}/avatar.{ext}`. Public read (node cards render
-- <image href=...>), writes restricted to editors. RLS on storage.objects
-- must be enabled (it is by default on hosted Supabase).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'person-photos',
  'person-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects
  for select to authenticated using (bucket_id = 'person-photos');

drop policy if exists photos_write on storage.objects;
create policy photos_write on storage.objects
  for all to authenticated
  using (bucket_id = 'person-photos' and is_editor())
  with check (bucket_id = 'person-photos' and is_editor());

-- ── first admin ─────────────────────────────────────────────────────────
-- After the first Google sign-in, run (as service_role / dashboard):
--   insert into user_roles (user_id, role) values ('<your-auth-uid>', 'editor')
--   on conflict (user_id) do update set role = excluded.role;
-- That editor can then grant further roles from the app (future UI) or SQL.
