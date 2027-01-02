# Supabase setup

## 1. Create the project

1. New project at <https://supabase.com/dashboard>.
2. **Authentication → Providers → Google**: enable, add client ID/secret
   (Google Cloud console → OAuth client, authorized redirect =
   `https://<project-ref>.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration**: set Site URL to your Pages URL
   (`https://www.ebrahimkaram.com/Karam-Family-tree/`) and add both that URL
   and `http://localhost:5173/` to Redirect URLs. Remove stale redirect URLs
   such as `http://localhost:3000/`.

## 2. Apply the schema

```bash
npx supabase link --project-ref <ref>   # one time
npx supabase db push                    # applies supabase/migrations/
```

or run the files in `supabase/migrations/` in numeric order in the dashboard
SQL editor.

The migrations create the public `person-photos` Storage bucket, limit uploads
to 5 MB, allow JPEG/PNG/WebP/GIF images, and restrict writes to editors/admins.

`0002_auto_karam_viewers.sql` creates a trigger that grants the `viewer` role
when a new Google account's full name ends in `Karam` (Supabase does not store
Google's `family_name`). It also backfills matching existing accounts and changes
read policies to require a viewer/editor/admin role. Users can edit their Google name,
so this is a convenience filter, not proof of identity.

`0003_role_dropdown.sql` turns `user_roles.role` into an enum, so you can change
someone's role from a dropdown in **Table Editor → user_roles**.

`0004_role_email.sql` adds an `email` column to `user_roles` so you can tell who
each row belongs to. It is filled in automatically; don't edit it by hand.

`0005_pending_guests.sql` adds an editor-managed `pending_guests` allowlist.
Emails can be pre-authorized as `viewer` or `editor` before their first Google
sign-in. If the account already exists, changing the allowlist grants or updates
its role immediately. Removing an allowlist row does not revoke an already
granted role; update or delete the corresponding `user_roles` row instead.

`0006_maiden_names.sql` adds optional English and Arabic maiden-name columns to
the `people` table. Apply it before running a build that expects those fields.

`0007_realtime_publication.sql` adds `people` and `marriages` to the
`supabase_realtime` publication so open browsers receive live updates.

`0008_admin_role.sql` adds the `admin` role while keeping `religion`,
`national_id`, and `registration` on `people`. Column privileges hide those
values from direct Supabase reads, and admin-only functions read and update
them. Only admins can grant roles or manage `pending_guests`.

## 3. Grant the first admin

Sign in once via the app (Google), then in SQL:

```sql
insert into user_roles (user_id, role)
values ('<your-auth-uid-from-auth.users>', 'admin')
on conflict (user_id) do update
set role = excluded.role;
```

Make further grants in the Table Editor or SQL until the in-app role UI lands.
Only admins can change `user_roles`. Karam family members receive viewer
access automatically from their Google full name.

## 4. Pre-authorize guests

Add an email before the person signs in:

```sql
insert into public.pending_guests (email, role)
values ('person@example.com', 'viewer')
on conflict (email) do update
set role = excluded.role;
```

Use `editor` instead of `viewer` to allow normal edits, or `admin` to also allow
viewing and editing the protected fields. Email matching is case-insensitive.
The matching Google user receives the role automatically when their account is
created. Admins can manage these rows in **Table Editor → pending_guests**;
RLS prevents viewers and editors from reading or changing the allowlist.

## 5. Wire the app

```bash
cp .env.example .env
# fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY, then:
npm run dev
```

Without a `.env` the app runs local-only (localStorage) as an admin with a
banner — useful for UI work with no backend.

For GitHub Pages, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as
repository Actions secrets. The publishable/anon key is safe for the browser;
never use the service-role key.
