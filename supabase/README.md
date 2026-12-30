# Supabase setup

## 1. Create the project

1. New project at <https://supabase.com/dashboard>.
2. **Authentication → Providers → Google**: enable, add client ID/secret
   (Google Cloud console → OAuth client, authorized redirect =
   `https://<project-ref>.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration**: Site URL = your Pages URL
   (`https://<owner>.github.io/Karam-Family-tree/`), plus `http://localhost:5173`
   for dev.
4. **Database → Publications**: add `people` and `marriages` to
   `supabase_realtime`.

## 2. Apply the schema

```bash
npx supabase link --project-ref <ref>   # one time
npx supabase db push                    # applies supabase/migrations/
```

or paste `supabase/migrations/0001_schema.sql` into the dashboard SQL editor.

The migration creates the public `person-photos` Storage bucket, limits uploads
to 5 MB, allows JPEG/PNG/WebP/GIF images, and restricts writes to editors.

`0002_auto_karam_viewers.sql` creates a trigger that grants the `viewer` role
when a new Google account's full name ends in `Karam` (Supabase does not store
Google's `family_name`). It also backfills matching existing accounts and changes
read policies to require a viewer/editor role. Users can edit their Google name,
so this is a convenience filter, not proof of identity.

`0003_role_dropdown.sql` turns `user_roles.role` into an enum, so you can change
someone's role from a dropdown in **Table Editor → user_roles**.

`0004_role_email.sql` adds an `email` column to `user_roles` so you can tell who
each row belongs to. It is filled in automatically; don't edit it by hand.

## 3. Grant the first editor

Sign in once via the app (Google), then in SQL:

```sql
insert into user_roles (user_id, role)
values ('<your-auth-uid-from-auth.users>', 'editor')
on conflict (user_id) do update
set role = excluded.role;
```

Make further grants in the Table Editor or SQL until the in-app role UI lands. Karam family members
receive viewer access automatically from their Google full name.

## 4. Wire the app

```bash
cp .env.example .env
# fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY, then:
npm run dev
```

Without a `.env` the app runs local-only (localStorage) with a banner —
useful for UI work with no backend.

For GitHub Pages, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as
repository Actions secrets. The publishable/anon key is safe for the browser;
never use the service-role key.
