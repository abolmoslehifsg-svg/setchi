# TEST_REPORT — v7.5 release (the only current section; older sections below are history)

## Environment
Linux sandbox, Node 22.23.5 (project requires >= 22.22.2), Vitest 5.1.2, PGlite (WASM PostgreSQL), jsdom. **No access to Supabase, Cloudflare or GitHub Actions.** The exact final-run results are in the "Final run" table below (taken from the run on the extracted release archive).

## What the tests are and are not
SQL suites run on PGlite with a simulated `auth.uid()` and a FAKE `storage` schema; UI/client suites use mock Supabase clients labelled as mocks. They prove local logic, RLS/grant intent and error handling. They do **not** prove real PostgREST, real JWTs, the real Storage service (signed URLs, wardrobe bucket policies), e-mail delivery, an Edge Function runtime, or any payment provider. **Real-Supabase verification: NOT VERIFIED. Production/Cloudflare verification: NOT VERIFIED. Browser E2E (Playwright): not present/not run. Desktop/mobile visual regression: not run.**

## Skipped tests
19 tests in `supabase/tests/concurrency.pg.test.ts` are skipped unless a throwaway PostgreSQL server is provided via `SETCHI_PG_PORT` (`MIGRATION_GUIDE.md` §H). They were not run.

## Test-count note
Removing the obsolete stray copies `src/{sizing,advice}.test.ts` and `src/StyleAdvisorRefined.test.tsx` (byte-identical duplicates of the suites in `src/lib/style-advisor/` and `src/components/style-advisor/`) lowered the count by 25 tests without removing any unique coverage.

## Final run (extracted release archive, Node 22.23.5; synthetic Supabase env values for builds — no real project)
| Check | Command | Result |
|---|---|---|
| Install | `npm ci` | 427 packages; `npm audit`: 0 vulnerabilities |
| Typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | exit 0 |
| Tests | `npm test` | **103 files passed, 1 skipped; 1241 tests passed, 19 skipped, 0 failed** |
| Production build | `npm run build:production` (root base path) | exit 0; `check-build-supabase` OK |
| Export (root) | `node scripts/verify-export.mjs out ""` | OK |
| GitHub Pages build | `NEXT_PUBLIC_BASE_PATH=/setchi npm run build` + `verify-export out /setchi` | exit 0 / OK |
| Drift expectations | `node scripts/gen-drift-expectations.mjs --check` | up to date |
| Migration sequence / drift audit / commerce SQL | `production-sequence`, `drift-audit`, `commerce-admin` suites | 68 tests passed (PGlite — not real Supabase) |
| Secrets | grep `service_role\|SUPABASE_SERVICE\|sb_secret_<20+ chars>` in `src` and `out` (non-test); `*.map` files in `out` | 0 matches; 0 source maps |
| Real Supabase / Cloudflare / GitHub Actions / browser E2E | — | **not run (unavailable)** |

## v7.5 suites
`supabase/tests/commerce-admin.test.ts` (18: wardrobe isolation/limits/private bucket policies, address guard, refunds, admin order cancel, logistics, finance, payment-moving functions closed to every API role, down/up twice), `supabase/tests/payment-core.test.ts` (12, fake provider only inside the test), `src/lib/wardrobe/remote.test.ts` (5), `src/lib/account-security.test.ts` (3), `src/app/admin/logistics-orders.test.tsx` (3), updated `live-pages.test.tsx` (finance) and `customer-data.test.ts` (address fixtures satisfy the new guard; the guard was not weakened).

---
# History (v7.1–v7.2 reports; counts are not current)
# SETCHI V7.1 — Test report

## Environment
Linux sandbox, Node (project `engines`), Vitest 5.1.2, PGlite 17 (WASM PostgreSQL), jsdom for component tests. No network access to Supabase/Cloudflare/GitHub Actions.

## Results (final run, on the delivered tree)
| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | 0 errors |
| Lint | `npm run lint` | 0 errors/warnings output |
| Full tests | `npm test` | **80 files passed, 1 skipped; 1045 tests passed, 19 skipped, 0 failed** (V7.2 final run; V7.1 was 975) |
| Drift expectations fresh | `node scripts/gen-drift-expectations.mjs --check` | up to date |
| Build (GitHub Pages path) | `NEXT_PUBLIC_BASE_PATH=/setchi npm run build` | OK |
| Export check | `node scripts/verify-export.mjs out /setchi` | OK |
| Build (Cloudflare root) | `NEXT_PUBLIC_BASE_PATH= npm run build` + `verify-export out ""` | OK |
| Secret guard | grep `service_role\|SUPABASE_SERVICE` in `src out` (non-test) | no matches |
| Public env check | `node scripts/check-public-env.mjs` | OK (warns: Supabase not configured at build time) |

The 19 skipped tests are pre-existing (conditionally skipped suites); v7 had 887 passed / 19 skipped, so V7.1 adds 88 tests.

## New/changed tests
- `supabase/tests/seller-security-regression.test.ts` — 48 tests (F-01…F-11). Written first: **9 failed against the v7 schema** (proving the findings), 48/48 after `20261228`.
- `supabase/tests/drift-audit.test.ts` — 40 tests: audit script is read-only (static scan, READ ONLY transaction, DB unchanged), no PII, clean DB gives no FAIL/MISSING/UNEXPECTED/WARNING, ~31 injected drift cases each reported MISSING/FAIL/UNEXPECTED and never PASS.
- `supabase/tests/production-sequence.test.ts` — 10 tests: full clean-DB migration sequence, allow-lists, frontend RPC parameter-name contract (≥12 call sites), rollback script applies and 20261228 re-applies.

## What these tests are NOT
They run on PGlite with a simulated `auth.uid()` and a fake `storage` schema. They do **not** exercise real Supabase: PostgREST, the Storage service, real JWTs, hosted PG version/extensions, or production data. **Real-Supabase verification: NOT VERIFIED. Cloudflare deployment verification: NOT VERIFIED. GitHub Actions: not run.**
Not tested at all: real concurrent sessions, partial-refund netting (schema limitation), real image upload through Storage.

## V7.2 additions (local simulation only)
New suites: `catalog-diagnostic.test.ts` (7), `cms-foundation.test.ts` (21, PGlite), `page-builder/validate.test.ts`, `client.test.ts`, `PageRenderer.test.tsx` (29 together), `demo-products`, `SafeImage`, `/seller`, `OutfitCarousel.db-mode`. Both builds (`/setchi` and root) + `verify-export` OK; guard grep empty. Not run: real Supabase, Cloudflare, browser E2E (no Playwright in the repo).
