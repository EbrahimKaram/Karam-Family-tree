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

## 3. Grant the first editor

Sign in once via the app (Google), then in SQL:

```sql
insert into user_roles (user_id, role)
values ('<your-auth-uid-from-auth.users>', 'editor');
```

Further grants are SQL-only until the in-app role UI lands.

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
