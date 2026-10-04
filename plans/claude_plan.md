# Karam Family Tree — Build Plan

## Overview
An interactive family tree app built with Vue 3 + D3.js, backed by Supabase (Postgres + Storage + Google Auth). Couples descend from a shared node; each family member is a card node showing name, DOB, and photo.

---

## Tech Stack
- **Frontend**: Vue 3 (Composition API), D3.js v7
- **Build**: Vite
- **Database**: Supabase (Postgres)
- **Auth**: Supabase Auth with Google OAuth provider
- **File Storage**: Supabase Storage (photos stored as objects, URL saved in DB)
- **State**: Vue reactive + localStorage (offline/pre-Supabase fallback)

---

## Data Model

### `people` table (Supabase Postgres)
| column | type | notes |
|---|---|---|
| id | uuid (PK) | auto-generated |
| national_id | text | legacy ID from Excel data |
| first_name | text | English |
| last_name | text | English |
| first_name_ar | text | Arabic |
| last_name_ar | text | Arabic |
| father_id | uuid | FK → people.id |
| mother_id | uuid | FK → people.id |
| gender | text | 'Male' / 'Female' |
| birthday | date | |
| religion | text | |
| registration | text | |
| notes | text | |
| photo_url | text | Supabase Storage public URL |
| created_at | timestamptz | auto |
| updated_at | timestamptz | auto |

### `marriages` table
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| person_a_id | uuid | FK → people.id |
| person_b_id | uuid | FK → people.id |
| marriage_date | date | nullable |
| notes | text | nullable |

### `user_roles` table
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| user_id | uuid | FK → auth.users.id |
| role | text | `'viewer'` or `'editor'` |
| granted_by | uuid | FK → auth.users.id — who granted this role |
| created_at | timestamptz | auto |

---

## Image Storage Strategy
- Photos are uploaded to **Supabase Storage** (bucket: `person-photos`)
- Each file named `{person_id}/avatar.{ext}`
- Only the **public URL** is saved in `people.photo_url`
- In the UI, the node renders `<img :src="person.photoUrl" />` — falls back to a default avatar SVG
- Pre-Supabase: local object URL or base64 preview in the editor, replaced with Supabase URL after upload

---

## Tree Visualization (D3.js)

### Layout
- **Couple display**: Husband and wife are two separate circular/card nodes connected by a horizontal marriage line. Children hang vertically below the midpoint of that line.
- **Single parent**: Children hang directly below the single node.
- D3 custom layout (not d3.tree) to support couple-pair horizontal grouping.

### Node Card
- Circular photo (avatar placeholder if none)
- Full name in English (first + last)
- Full name in Arabic below (right-aligned, Arabic font)
- Date of birth
- Subtle gender color indicator
- Click → opens edit/detail sidebar
- Collapse/expand button on nodes with children

### Interactions
- Pan & zoom (d3.zoom)
- Click node → select & open sidebar
- Right-click / long-press → context menu (Add child, Add spouse, Add parents, Delete)
- Drag to reposition? (Phase 2)

---

## Edit Sidebar (PersonSidebar.vue)
Fields:
- First name, Last name
- Date of birth
- Gender
- Religion
- National ID
- Registration
- Notes
- Photo: URL field + "Upload photo" button → uploads to Supabase Storage, populates URL

Marriage section:
- List current marriages with spouse name + date
- Add marriage (search existing people or create new person)

Actions: Save, Delete person

---

## Auth (Supabase + Google OAuth)
- Sign-in with Google via Supabase Auth
- **View**: requires authenticated session (any signed-in Google user)
- **Edit**: requires `role = 'editor'` in `user_roles` table; checked both client-side (hides edit UI) and enforced server-side via RLS
- Row Level Security (RLS) on Supabase tables:
  - `people`, `marriages`: SELECT allowed for any authenticated user; INSERT/UPDATE/DELETE only if `user_roles.role = 'editor'`
  - `user_roles`: managed by an admin editor only
- User profile stored in `auth.users` (managed by Supabase)

---

## Phases

### Phase 1 — Visualization (done)
- [x] People data exists in `src/data/people.json`
- [x] Rebuild `buildFamilyTree.js` to produce couple-aware hierarchy
- [x] Rewrite `FamilyTreeD3.vue` with couple-node layout
- [x] Node card: photo circle, name, DOB
- [x] Edit sidebar wired to tree state
- [x] LocalStorage persistence

### Phase 2 — Supabase Backend (implemented, needs a live project to verify)
- [x] Create Supabase project + schema (people, marriages tables) — see `supabase/migrations/0001_schema.sql`
- [x] `supabaseRepository.js` — full CRUD (fetch, upsert, delete-orphans) + realtime
- [x] Photo upload to Supabase Storage
- [x] Replace localStorage with Supabase as source of truth (when configured; localStorage remains the offline fallback)

### Phase 3 — Auth (implemented, needs a live project to verify)
- [x] Enable Google OAuth in Supabase dashboard (manual step — see `supabase/README.md`)
- [x] Add login/logout flow in Vue (`useAuth`)
- [x] Guard edit actions behind auth check (`canEdit` + RLS)
- [x] Apply RLS policies on tables
- [ ] In-app role-grant UI (currently SQL-only)

---

## File Structure (as built)
```
src/
  main.js
  App.vue                    ← shell: auth gate, toolbar, tree + sidebar
  styles.css
  config/env.js              ← VITE_SUPABASE_* reads, isSupabaseConfigured()
  lib/supabaseClient.js      ← lazy singleton (null when unconfigured)
  auth/
    useAuth.js               ← session, role, canEdit, Google sign-in/out
    LoginButton.vue
  family/
    useFamilyTree.js         ← state, guards, undo; takes { repository, canEdit }
    repository.js            ← FamilyRepository interface (load/save/subscribe/uploadPhoto)
    localRepository.js       ← localStorage backend + multi-tab sync
    supabaseRepository.js    ← Postgres + Storage + realtime backend
    buildFamilyTree.js       ← data → D3-ready hierarchy (pure)
    avatarPlaceholder.js
  tree/
    FamilyTreeD3.vue         ← props in, events out (springs + links still inside)
    backdrop.js              ← ambient canvas (createBackdrop factory)
    personCard.js            ← node card builder
    palette.js               ← shared theme colors
    TreeContextMenu.vue      ← right-click menu (presentational)
  components/
    PersonSidebar.vue        ← edit/detail panel (:editable for viewers)
  data/
    people.json              ← anonymized seed
supabase/
  migrations/0001_schema.sql ← people, marriages, user_roles + RLS + Storage
tests/
  family/ (useFamilyTree, buildFamilyTree, repositories, injection)
  auth/ (useAuth local mode)
```

---

## Open Questions / Decisions Needed
- ✅ **Multiple disconnected family branches are supported.** No single forced root; each independent lineage renders as its own sub-tree on the canvas.
- ✅ **Auth required to view.** The tree is not publicly accessible — users must sign in with Google to see anything.
- ✅ **Role-based edit access.** A `user_roles` table controls whether a signed-in user has `viewer` or `editor` access. Only editors can create, update, or delete nodes.
- ✅ **Intra-family marriages are supported.** Two existing people in the tree can be linked as spouses. The data model already handles this (the `marriages` table references two `people` IDs). The D3 layout will render a cross-branch marriage line between the two existing nodes rather than creating a duplicate node — making the graph a DAG, not a strict tree.
- ✅ **Bilingual names.** Each person stores both an Arabic name and an English name. Both are displayed on the node card. UI chrome (buttons, labels, sidebar fields) is in English.
