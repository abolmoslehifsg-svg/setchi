# TEST_REPORT — Phase 12 (admin products on Supabase) — every row executed in this session; Node 22, Linux; NOTHING ran against a real Supabase project

Simulators only: PGlite (Postgres 17 WASM, hand-made roles, fake `auth.uid()`, fake `storage` schema), a throw-away PG16 cluster, jsdom with fake clients, and an in-test adapter standing in for PostgREST/Storage in `admin-roundtrip.test.ts`. PostgREST embed syntax, real JWT/Auth, the real Storage service and its policies were NOT exercised.

| # | Command | Real result |
|---|---|---|
| 1 | `rm -rf node_modules .next out && npm ci` | exit 0; `npm audit`: 2 vulnerabilities (PostCSS inside next; fix needs next@16, not applied) |
| 2 | `npm run typecheck` | exit 0, no errors |
| 3 | `npm run lint` | exit 0, 0 errors, 0 warnings |
| 4 | `npm test` | exit 0 — 45 files passed, 1 skipped; **667 tests passed, 19 skipped** (PG16-only concurrency tests) |
| 5 | `SETCHI_PG_HOST=/tmp SETCHI_PG_PORT=5544 SETCHI_PG_USER=postgres npx vitest run` (PG16 cluster) | exit 0 — 46 files passed; **686 tests passed, 0 skipped** |
| 6 | `npx vitest run supabase/tests/rls supabase/tests/commerce supabase/tests/storefront supabase/tests/admin-products supabase/tests/admin-roundtrip` | 5 files passed, **200 tests passed** (admin-products 24, admin-roundtrip 6) |
| 7 | `npx vitest run src/lib/marketplace/admin-products-client` | 18 passed |
| 8 | `npx vitest run src/app/admin` | 15 passed across 3 files, includes the 7 page tests |
| 9 | `npm run seed:sample:check` | "sample catalog seed is up to date" |
| 10 | `NEXT_PUBLIC_BASE_PATH=/setchi npm run build` + `node scripts/verify-export.mjs out /setchi` | build OK; "verify-export OK … under /setchi/" |
| 11 | `NEXT_PUBLIC_BASE_PATH= NEXT_PUBLIC_SUPABASE_URL=https://dummy.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build` + `node scripts/verify-export.mjs out ""` | build OK (73/73 pages); "verify-export OK … under /" |
| 12 | `npm run build` (default env) | Compiled successfully |
| 13 | `grep -rl service_role out` / non-test `src` | 0 files / 0 files |

Not run: anything against a real Supabase project; Playwright/browser E2E (cannot be installed here).

# TEST_REPORT — Phase 11 (every row below was executed in this session; Node 22, Linux; nothing here ran against a real Supabase project)

Environment limits: no Supabase credentials/CLI, `supabase.com` is unreachable, Docker is off. "PGlite" = Postgres 17 WASM with hand-made `anon`/`authenticated` roles and a fake `auth.uid()`; "PG16" = a throw-away local PostgreSQL 16 cluster. **Neither is Supabase**: PostgREST, GoTrue/JWT handling, `pg_cron` and the real grants of a Supabase project are NOT covered.

| # | Command (run in the project root) | Real result |
|---|---|---|
| 1 | `rm -rf node_modules .next out && npm ci` | exit 0 — 428 packages added; `npm audit` summary: 2 vulnerabilities (1 moderate, 1 high) |
| 2 | `npm run typecheck` | exit 0, no errors |
| 3 | `npm run lint` | exit 0, 0 errors, 0 warnings |
| 4 | `npm test` (Vitest, PGlite) | exit 0 — **41 files passed, 1 skipped; 612 tests passed, 19 skipped** (the 19 are the PG16-only concurrency tests) |
| 5 | `SETCHI_PG_HOST=/tmp SETCHI_PG_PORT=5544 SETCHI_PG_USER=postgres npx vitest run` (PG16 cluster started with `initdb` + `pg_ctl`) | exit 0 — **42 files passed; 631 tests passed, 0 skipped** (includes the real-concurrency tests) |
| 6 | `npx vitest run supabase/tests/rls` | exit 0 — 30 passed |
| 7 | `npx vitest run supabase/tests/commerce` | exit 0 — 74 passed |
| 8 | `npx vitest run supabase/tests/storefront` | exit 0 — 66 passed |
| 9 | `npm run seed:sample:check` | exit 0 — "sample catalog seed is up to date" |
| 10 | `NEXT_PUBLIC_BASE_PATH=/setchi npm run build` then `node scripts/verify-export.mjs out /setchi` (demo mode, base path) | build exit 0; verify exit 0 — "routes + assets + fonts served under /setchi/" |
| 11 | `NEXT_PUBLIC_BASE_PATH= NEXT_PUBLIC_SUPABASE_URL=https://dummy.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build` then `node scripts/verify-export.mjs out ""` (Supabase-mode build, dummy values) | build exit 0; verify exit 0 — "... served under /" |
| 12 | `NEXT_PUBLIC_BASE_PATH= npm run build` + `node scripts/verify-export.mjs out ""` (default, no env) | build exit 0; verify exit 0 |
| 13 | `grep -rl service_role out` (after build 11) / `grep -rl service_role src` excluding tests | 0 files / none |
| 14 | `npm audit` | 2 vulnerabilities: PostCSS bundled inside `next` (moderate/high); the only fix offered is `next@16.5.2` (breaking) — not applied, out of scope |

## New regression tests added in Phase 11 (all included in rows 4–8)
- SQL (`storefront.test.ts`, +~38): sellers cannot DELETE inventory (also not with a temporary delete policy — the trigger refuses); rows with `reserved>0` cannot be deleted even by the operator role; `variant_id` is immutable; `quantity < reserved` refused, allowed after cancel; expiry releases reservation once and paying after expiry is refused; payment consumes stock once; suspended/rejected/pending sellers' products, images, variants, stock view and search results are invisible to anon + customers but visible to the owner/admin; `create_order` refuses a suspended seller; anon/customer cannot read any sensitive table (incl. `app_migrations`); every SECURITY DEFINER function has `search_path=public, pg_temp`; exact EXECUTE allow-lists for `anon` and `authenticated`; zero/negative price rejected by the database, a legacy zero-priced variant is not purchasable and not searchable; offset > 1000 is capped; limit clamped; the new indexes exist and the migration is re-runnable.
- Checkout recovery (`online-order.test.tsx`, +4): status read fails → cart AND idempotency key kept, recovery record stored, code shown with a warning; retry after the network returns shows the real status and only then clears cart/key; refresh restores the confirmation from the record without a second `create_order`; re-submit uses the same key and returns the same order; lookup by code distinguishes "not found" from "network error".
- IndexedDB (`storage.test.ts`, +3): abort after `put()` succeeded is not reported as saved and the localStorage copy is kept; abort during migration keeps the legacy backup; synchronous `put()` failure rejects instead of hanging.
- Backup/restore (`updates.test.ts`, 9): validation before any change, whole backup rejected on one bad value, legacy files accepted, unknown keys ignored+reported, merge vs full restore (absent keys removed only in full restore), safety snapshot, quota failure reported, mid-restore failure rolled back.
- Comments (`comments.test.ts`, 7): quota failures return `ok:false` for add/vote/delete/admin delete/bulk delete and leave data unchanged; markup stays inert text; control/bidi characters stripped; malformed stored records ignored.
- Customer password (`user-auth.test.ts`, 6): one exact-as-typed policy, legacy trimmed hashes and plaintext accounts still log in.
- Wardrobe engine (`engine.test.ts`, 11): symmetric colour compatibility over a colour matrix, reversed item order gives the same score, clashing shoe/outer layer never suggested (even as the only one), deterministic ordering, missing/invalid attributes do not throw.
- Search (`page.test.tsx` +6, `search.test.ts` +3): Enter during debounce sends exactly one request; retry repeats; filter change during "load more" drops the late page and restarts at offset 0; failed "load more" keeps results; offset never > 480; demo filters use variant-level semantics like SQL.
- About image (`AboutImage.test.tsx`, 2), admin layout re-validation on focus / fail-closed / no polling in demo mode (`layout.test.tsx`, 3).
- Mutation-style checks: tests that read the `rls.sql` tail copy were confirmed in Phase 10 to detect reverted SQL; in Phase 11 the new SQL assertions were written together with the SQL changes (not separately mutation-tested, except where noted in BUG_REVIEW).

## NOT executed / not verifiable here (stated plainly)
- Anything against a real Supabase project: PostgREST behaviour, real JWT/RLS, GoTrue sign-up/sign-in, grants as Supabase applies them, `pg_cron`, the `pg_trgm` index creation (its migration block is guarded and only ran on PGlite).
- A real browser (IndexedDB abort/quota, back-forward cache, multiple tabs) — the tests use jsdom + `fake-indexeddb`.
- Payment gateway (none is integrated), refunds, email.
- The earlier manual staging checklist in `SETUP-FA.md` (Phase 9) is still not done by anyone.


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
