# Karam Family Tree

An interactive family tree for the Karam family, built with Vue 3 + D3.js and styled
like a deep-space observatory — dark canvas, glowing connections, glassy node cards.

**Browse:** pan & zoom the canvas, click a node to see details, use the search box to
jump to anyone. **Edit:** right-click a node for actions (add child / spouse / parents,
delete, collapse), or click a node and edit every field in the sidebar. Arabic-name
fields suggest locally generated Arabic spellings when Latin letters are typed.
Edits are saved to the active backend.

## Run it locally

```bash
npm install
npm run dev      # dev server with hot reload
npm run build    # production build into dist/
npm run preview  # preview the production build
npm test         # vitest suite (guards, undo, layout, repos, UI)
```

## Backend: local or Supabase

Without credentials the app runs **local-only** (browser localStorage, full
access, "Local mode" badge). To share one live tree:

```bash
cp .env.example .env   # fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
```

then apply all `supabase/migrations/` files in numeric order with
`npx supabase db push` (or use the dashboard SQL editor) and grant yourself admin — see
`supabase/README.md`. Google sign-in is then required to view; new users land
as **viewers** (read-only) until an admin grants them the `editor` or `admin`
role. Admins can pre-authorize an email as a `viewer`, `editor`, or `admin` in
`pending_guests`; see `supabase/README.md`. Writes are enforced server-side
by RLS; the UI's `canEdit` and admin-field visibility gates are UX only.
Admins can switch between Admin, Editor, and Viewer modes from the top bar.
Admin-only fields are visible and editable only while Admin mode is selected.

## Data

## Deploy it (GitHub Pages)

This repo ships with a workflow (`.github/workflows/deploy.yml`) that builds the app
and deploys `dist/` to GitHub Pages on every push to `main`.

One-time setup (a repo admin does this once):

1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` — the site goes live at
   `https://www.ebrahimkaram.com/Karam-Family-tree/`.

> Note: GitHub Pages on a **private** repository requires a paid GitHub plan
> (Pro / Team / Enterprise). On a free account, either make the repo public or
> upgrade — otherwise the deploy step will fail on billing.

The Vite config uses `base: './'` so the built app works under the
`/Karam-Family-tree/` sub-path with no extra configuration. If Supabase is
enabled, this exact custom-domain URL must also be allowed in **Authentication →
URL Configuration**.

## Data

- Seed data lives in `src/data/people.json` (`people` + `marriages` arrays).
- At runtime the app loads from the active backend (Supabase when configured,
  else localStorage `karam-family-tree` key), falling back to the seed file.
  In localStorage mode, **Reset Data** in the top bar restores the seed; it is
  hidden when Supabase is configured. Undo/Redo covers your own edits, never
  changes made by other editors or tabs.
- Raw Excel registers must stay out of git (see `.gitignore` — real national
  IDs are PII). `data/convert_excel_to_json.py` is a starting-point converter
  (its output schema does not yet match the app's — adapt it before using).

### Person fields

`id`, `first_name`, `last_name`, `first_name_ar`, `last_name_ar`,
`maiden_name`, `maiden_name_ar`, `gender` (`Male`/`Female`), `birthday`,
`father_id`, `mother_id`, `religion`, `national_id`, `registration`, `notes`,
`photo_url`. Maiden names are optional and shown only for female records. In
Supabase, `religion`, `national_id`, and `registration` remain on `people`,
but column privileges and admin-only database functions restrict access to
admins.

## Structure

- `src/family/` — domain: `useFamilyTree` (state, guards, undo), `repository`
  interface, `localRepository`, `supabaseRepository`, layout + avatar helpers.
- `src/auth/` — Google sign-in, viewer/editor/admin resolution, edit and
  admin-field permissions.
- `src/tree/` — rendering pieces: backdrop canvas, person card, palette,
  context menu. (Spring physics + link math still live in `FamilyTreeD3.vue` —
  next extraction.)
- `src/config/`, `src/lib/` — env reads, Supabase client singleton.
- `supabase/migrations/` — Postgres schema + RLS + Storage policies.

## Roadmap

- **Phase 2 (mostly done):** Supabase backend (Postgres + Storage) —
  repository, schema/RLS, realtime sync, photo uploads. Remaining: run a real
  import, multi-device conflict drill.
- **Phase 3 (mostly done):** Google sign-in + `viewer`/`editor`/`admin` roles.
  Remaining: in-app role-grant UI (currently admin-only SQL/Table Editor).
