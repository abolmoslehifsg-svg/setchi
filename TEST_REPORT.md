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
