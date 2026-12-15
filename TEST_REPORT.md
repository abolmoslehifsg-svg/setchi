# TEST_REPORT — Phase 9 (Node v22, npm 10; all executed in this session)

**Real Supabase (Auth / PostgREST / JWT / pg_cron / staging): NOT RUN — no access** (no CLI, no credentials, `supabase.com` blocked by the session proxy, Docker daemon not running). Every result below is a local test: fake client, PGlite (Postgres 17 WASM, simulated roles) or a throwaway PostgreSQL 16 cluster. None of it proves Supabase behaviour.

| Step | Environment | Role / user type | Result | Real Supabase? |
|---|---|---|---|---|
| `npm ci` (after deleting node_modules/.next/out) | Node 22 | – | exit 0 | – |
| `npm run typecheck`, `npm run lint` | local | – | 0 errors / 0 problems | – |
| `npm test` | local, jsdom + PGlite | fake client / simulated roles | 26 files passed, 1 skipped; **464 passed, 19 skipped** | No |
| `npx vitest run` with `SETCHI_PG_*` | throwaway PostgreSQL 16 (multi-connection) | postgres roles | **27 files, 483 passed, 0 failed** | No |
| SQL suites on PGlite | rls 30, commerce 74, storefront 32 | anon / customer / seller / other seller / admin (set role + jwt sub) | all passed (136 incl. skipped-file total) | No (PGlite) |
| `npm run seed:sample:check` | local | – | up to date | – |
| Build, database mode (dummy URL/key, basePath `/setchi`) + `verify-export` | local | – | exit 0 / OK | No (dummy env, no request) |
| Build, demo mode + `verify-export` | local | – | exit 0 / OK | – |
| `service_role` scan, non-test `src/` and `out/` (both builds) | local | – | no match | – |
| `npm audit` | registry | – | 2 advisories (PostCSS inside `next`, now rated high; fix = `next@16`, out of scope) | – |

## New in Phase 9 (storefront.test.ts 19 → 32, catalog-client/hook/cart tests adapted)
- Stock view: customer/anon get exactly `variant_id, product_id, available` (=quantity−reserved); `quantity`/`reserved` are rejected on the view and unreadable on the table (anon: permission denied; customer: no rows); no insert/update through the view; customer cannot modify inventory; seller sees/edits only own rows (still cannot touch `reserved`); another seller sees none; admin sees all with counters; inactive variant / draft product / suspended seller disappear from the view; `create_order` works for a customer without inventory access, ignores forged `price`/`available`/`stock`, rejects over-stock, and exact-stock order drives `available` to 0.
- Role matrix (local): customer cannot change `profiles.role`; sees only own profile; cannot create an approved seller; `import_sample_catalog` denied to anon.
- Catalog client: requests never touch `inventory`; filters include `sellers.status`, `product_variants.is_active`; stock failure fails the whole load; junk stock rows ignored; missing stock row ⇒ 0.

## NOT executed (stated plainly)
- Auth 12 scenarios, PostgREST embedded select (`sellers!inner` + `sellers.status` filter), view access through PostgREST, real-JWT RLS, migrations on a fresh and a legacy staging project, pg_cron job/run history, the 15-step staging checkout. The runbook for each is in `SETUP-FA.md` §Phase 9.
- A local PostgREST binary run was attempted and blocked by the environment safety check; not retried or bypassed.
- Browser E2E and `knip` remain blocked by the environment.
