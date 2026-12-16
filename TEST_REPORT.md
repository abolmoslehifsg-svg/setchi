# TEST_REPORT — Phase 10 (executed this session, Node 22)

Real Supabase / Cloudflare Pages deployment / real browser: **NOT TESTED** (no access). Everything below is fake-client, PGlite, throwaway PostgreSQL 16 or jsdom.

| Step | Result |
|---|---|
| `npm ci` (clean), typecheck, lint | 0 errors / 0 problems |
| `npm test` | 36 files passed, 1 skipped; **535 passed, 19 skipped** |
| With throwaway PostgreSQL 16 | **37 files, 554 passed, 0 failed** |
| SQL on PGlite | rls 30, commerce 74, storefront 43 (11 new search tests) — all passed |
| Build, root domain (`NEXT_PUBLIC_BASE_PATH=` empty, Supabase mode, dummy env) + `verify-export` | OK; CSS font URLs `/_next/static/media/vazirmatn-*.woff2`, all 200 |
| Build, `/setchi` base path, demo mode + `verify-export` | OK; font URLs `/setchi/_next/static/media/…`, all 200 |
| `service_role` scan (`src` non-test, both `out/`) | no match |
| `npm audit` | same 2 PostCSS-in-next advisories (fix needs next@16, out of scope) |

New tests: admin-auth local (10) + Supabase fake (6) + login page (4), PasswordField (3), hero-image (2) + HomeHero (3), search helpers (7), search client (4), search page (13), fonts static (6), SQL search (11). Mutation checks: removing the approved-seller filter or the LIKE escaping in the search SQL makes tests fail.

Not performed: real browser/mobile layout check (no browser available — layout verified only by code review: RTL wrapper `dir=ltr` for the password control, grid breakpoints), real font rendering, Cloudflare build, real Supabase Auth/RPC/PostgREST.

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
