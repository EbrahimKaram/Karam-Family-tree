# Karam Family Tree

An interactive family tree for the Karam family, built with Vue 3 + D3.js and styled
like a deep-space observatory — dark canvas, glowing connections, glassy node cards.

**Browse:** pan & zoom the canvas, click a node to see details, use the search box to
jump to anyone. **Edit:** right-click a node for actions (add child / spouse / parents,
delete, collapse), or click a node and edit every field in the sidebar. Edits are saved
to the browser's localStorage.

## Run it locally

```bash
npm install
npm run dev      # dev server with hot reload
npm run build    # production build into dist/
npm run preview  # preview the production build
```

## Deploy it (GitHub Pages)

This repo ships with a workflow (`.github/workflows/deploy.yml`) that builds the app
and deploys `dist/` to GitHub Pages on every push to `main`.

One-time setup (a repo admin does this once):

1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` — the site goes live at
   `https://<owner>.github.io/Karam-Family-tree/`.

> Note: GitHub Pages on a **private** repository requires a paid GitHub plan
> (Pro / Team / Enterprise). On a free account, either make the repo public or
> upgrade — otherwise the deploy step will fail on billing.

The Vite config uses `base: './'` so the built app works under the
`/Karam-Family-tree/` sub-path with no extra configuration.

## Data

- Seed data lives in `src/data/people.json` (`people` + `marriages` arrays).
- At runtime the app loads from localStorage (`karam-family-tree` key), falling back
  to the seed file. **Reset Data** in the top bar restores the seed.
- `data/Baskinta Names.xlsx` is the raw family register; `data/convert_excel_to_json.py`
  is a starting-point converter (its output schema does not yet match the app's —
  adapt it before using).

### Person fields

`id`, `first_name`, `last_name`, `first_name_ar`, `last_name_ar`, `gender`
(`Male`/`Female`), `birthday`, `father_id`, `mother_id`, `religion`,
`national_id`, `registration`, `notes`, `photo_url`.

## Roadmap

- **Phase 2:** Supabase backend (Postgres + Storage) so the whole family shares one
  live tree instead of per-browser localStorage. `src/services/supabaseAdapter.js`
  is the placeholder.
- **Phase 3:** Google sign-in + `viewer`/`editor` roles per `plans/claude_plan.md`.
