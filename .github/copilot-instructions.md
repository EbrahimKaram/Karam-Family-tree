# Karam Family Tree

This is a Vue 3 Composition API application using plain JavaScript, D3, Vite, and Vitest. Use Node 26.x as declared in `package.json`.

## Commands

- Install the locked dependencies: `npm ci`
- Start local development: `npm run dev`
- Run the full suite: `npm test`
- Run one test file: `npm test -- tests/family/useFamilyTree.test.js`
- Run one named test: `npm test -- tests/family/useFamilyTree.test.js -t "allows addSpouse for a single person"`
- Build for production: `npm run build`
- Preview the production build: `npm run preview`

Vitest runs in `happy-dom`; `vite.config.js` clears `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` during tests so the default path is local mode. `npm run build` is the deployment-equivalent frontend check.

For a live Supabase project, link once with `npx supabase link --project-ref <ref>`, then apply migrations in numeric order with `npx supabase db push`.

## Architecture

- `src/main.js` mounts `src/App.vue`. `App.vue` is the application coordinator: it initializes auth, gates rendering on access, chooses local storage or Supabase, owns confirmations/toasts/search/editor state, and translates UI events into domain mutations.
- `src/family/useFamilyTree.js` is the domain-state singleton. Its refs, active repository, permission ref, and history are module-level and therefore shared across all callers. It owns CRUD, guards, selection/collapse view state, 50-step record-level undo/redo (`src/family/history.js`; remote changes are merged, never recorded or reverted), and persistence. Mutations stay synchronous in memory while repository saves run asynchronously.
- `src/family/repository.js` defines the `FamilyRepository` contract (`load`, `save`, `subscribe`, `uploadPhoto`). `localRepository` stores the whole `{ people, marriages }` snapshot under `karam-family-tree` with a storage version and supports cross-tab updates. `supabaseRepository` sends only the rows changed or removed since the app last loaded or saved (never deleting rows it has not seen), debounces saves, subscribes to realtime changes, and uploads photos to Storage.
- `src/auth/useAuth.js` is also a singleton. Without both Supabase environment variables the app uses local admin mode, which is fully editable and does not require a user. With Supabase configured, Google sign-in plus a `user_roles` viewer/editor/admin row is required. Admins are the only role allowed to view or edit religion, national ID, and registration. `canEdit` and admin visibility are UX gates; PostgreSQL RLS and Storage policies are the security boundary.
- `src/family/buildFamilyTree.js` is the pure flat-data-to-layout boundary. It converts people and marriages into positioned couple units, disconnected roots, nodes, marriage/family links, collapse metadata, and in-law links. Keep layout behavior testable there instead of embedding graph decisions in Vue.
- `src/components/FamilyTreeD3.vue` owns D3 zoom, interaction, spring animation, and SVG composition. `src/tree/personCard.js`, `backdrop.js`, `palette.js`, and `TreeContextMenu.vue` hold extracted render pieces. The component switches between its spring renderer and a static SVG path when reduced motion is requested; behavior and accessible interactions must remain aligned across both paths.
- `src/components/PersonSidebar.vue` is form UI around helpers in `src/family/personForm.js`. It emits save/delete/marriage actions rather than mutating the domain store.
- Seed data is `src/data/people.json`. Supabase migrations, RLS, role triggers, guest allowlisting, and Storage configuration live in `supabase/migrations/`; apply all files in numeric order. Deployments use GitHub Pages from `main`, with `base: './'` so relative assets work under the project subpath.

## Repository-specific conventions

- Keep relationship mutations and permission checks in `useFamilyTree`; render components should pass props and emit events. Compound actions such as adding a child, spouse, or parents must push one history entry and trigger one repository save for the whole user action.
- The application deliberately supports one spouse per person. `addMarriage` and `addSpouse` enforce this, and the layout renders only the first concurrent marriage. Removing a marriage does not unlink children. Deleting a person removes involved marriages and clears that person's IDs from children's `father_id`/`mother_id`.
- A layout/collapse unit is a couple, but its collapse key is the primary person's ID. Both spouse cards share the same hidden-descendant count and scale, and card spacing reserves the grown visual width/height. Preserve these geometry contracts with `buildFamilyTree` tests when changing collapse or in-law layout.
- New person fields must flow consistently through `createPersonDraft`/`normalizePerson`, sidebar inputs, `src/data/people.json`, `supabaseRepository`'s column lists and row mappers, and a new ordered Supabase migration. Admin-only fields must also be omitted from normal column lists and protected by column privileges plus admin-only database functions. Maiden names are optional and are displayed only for female records.
- IDs in seed data and the database are stable text IDs (`p1`, `m1`, or generated UUID text), not strict UUID columns. Parent and marriage references depend on those exact values.
- Use the existing repository injection seam and fake `FamilyRepository` implementations in unit tests; do not require a networked Supabase project. Because `useFamilyTree` is a singleton, tests that change its repository or `canEdit` ref must restore/reinject the local repository during setup.
- Errors from guards and repository failures surface through `lastError`/the UI toast. Keep the composable UI-agnostic: do not add browser dialogs, alerts, or component-level persistence inside it.
- Read Supabase configuration only through `src/config/env.js` and obtain the client through `src/lib/supabaseClient.js`. Browser code must use only the anon/publishable key; never add a service-role key to `VITE_*` variables.
- Keep D3 colors in `src/tree/palette.js` aligned with the CSS custom properties in `src/styles.css` when changing the observatory theme. Reuse `buildPersonCard` rather than duplicating person-card SVG across render paths.
- Remote photos use the `person-photos` bucket, `{personId}/avatar.{ext}`, a 5 MB limit, and JPEG/PNG/WebP/GIF. Local mode stores small photos as data URLs and caps them at 500 KB.
- Raw Excel registers contain PII and are intentionally ignored. Do not commit `.xlsx`/`.xls` source data, real national IDs, `.env`, or private Supabase credentials; `src/data/people.json` is the intended seed input.
