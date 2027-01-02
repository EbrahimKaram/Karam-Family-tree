---
name: analyze-election-register
description: Analyze the local Baskinta election-register workbook and generate reviewable, duplicate-safe people imports. Use when comparing the ignored XLSX register with a people CSV export or preparing SQL for Supabase.
---

# Analyze Election Register

## Privacy and scope

- Treat the workbook and national IDs as PII. Keep the source files local and do not commit the XLSX, CSV exports, generated SQL, or national IDs.
- Read configuration and schema from the repository. Do not connect to Supabase or run an import unless the user explicitly asks.
- Select a bounded family scope before generating SQL. Registration numbers are useful civil-register groups, but they are not proof that every row is biologically related.

## Inspect the sources

1. Confirm the workbook sheets and headers. The current Baskinta workbook has:
   - `1. بسكنتا جنوبي`
   - `2. بسكنتا شمالي`
   - `Religion Summary In North` (currently empty)
2. The two data sheets use these columns: `National ID`, `Name`, `Father`, `Mothers's Name`, `Gender`, `Birthday`, `Religion`, `Registration`, and `Notes`.
3. Read the people export as text to preserve leading zeros and blank values.
4. Also request a current `marriages` export. The people rows do not reveal existing spouse pairings, and simulating them from parent IDs alone can produce the wrong visual layout.
5. Normalize whitespace and Arabic Unicode before matching. Preserve the original Arabic spelling in the generated row.
6. Interpret gender `1` as `Male` and `2` as `Female`. Parse full birthdays as `D/M/YYYY`; store a year-only value in `notes` because the database birthday column is a date.

## Match and relationships

1. Match existing people by non-empty national ID first.
2. Do not treat a blank national ID as a duplicate key.
3. For new people, use deterministic hashed text IDs rather than random IDs.
4. Resolve a father only when a single male record matches `Father + child surname`, respecting gender and birthday order. Prefer an exact existing person, then a unique in-scope source row.
5. Resolve a mother only from an exact, unique female name match. Prefer an existing person, then a unique in-scope source row.
6. Leave ambiguous parent fields null and preserve the register's parent names in `notes`.
7. Insert all people first and attach parent references in a second statement, so foreign keys never depend on multi-row insertion order.

## Descendant-focused imports

- When the user names an ancestral couple, expand only through a proven descendant-parent pair. A single common given name is insufficient evidence.
- Use the full surname portion of a child's register name when reconstructing the father. Do not compare only the final surname token.
- Require a plausible minimum parent age (normally at least 15 years) when both birthdays are known. Reject cycles and children born before their inferred parent.
- Prefer a live person's ID when the national ID or parent/child evidence proves the match. Do not reuse a same-name person with a blank birthday unless the user supplied explicit evidence.
- Treat a father/mother pair as biological co-parents, not as proof of a current marriage. Add a marriage only from a current marriages export, an existing confirmed app relationship, or explicit user confirmation.
- If a register mother differs from a person's confirmed spouse, flag the result as a secondary biological-parent/in-law branch in the preview. Require explicit user confirmation before importing that branch, even when the child links are uniquely identified.
- A confirmed spouse is a negative disambiguator: if the source mother is different and the match relies only on a common father name, reject the branch. Only override this with explicit user confirmation that the father has children with that different mother.
- For common father names, disambiguate children with the known spouse's full Arabic name plus registration number and age plausibility. Include spelling variants only when the other parent and registration both agree.
- Never overwrite populated person fields. Fill only blank/NULL values from election data, while preserving the existing married surname, English names, notes, and relationships.

## Generate SQL

- Include `national_id`, `religion`, and `registration`; these admin-only columns require direct database access, so target the Supabase SQL editor rather than the browser repository.
- Cast CTE birthdays explicitly with `birthday::date` because PostgreSQL otherwise infers quoted ISO date values as `text`.
- Make reruns safe with deterministic IDs plus `ON CONFLICT`/`NOT EXISTS` checks.
- Never overwrite a reviewed existing person or an already-populated parent reference.
- Validate row counts, duplicate national IDs, dates, gender values, and every generated parent ID before delivering the file.
- Validate against both current people and current marriages. Re-run the SQL twice to prove idempotence.
- Validate row counts, duplicate national IDs, dates, gender values, every generated parent ID, and every marriage foreign key before delivering the file.
- Simulate the final graph and report component counts, imported descendants, couples, and remaining disconnected records. Do not describe a branch as connected unless the graph proves a path to the selected ancestor couple.
- Keep generated SQL and analysis reports in session storage, not in the repository.

## Recommended command pattern

Use Python with `pandas`/`openpyxl` for inspection and generation. Set `PYTHONIOENCODING=utf-8` in PowerShell when printing Arabic values.
