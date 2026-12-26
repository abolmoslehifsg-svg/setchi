# CURRENT STATUS (v7.5) — supersedes every "Update — Phase N" section below, which are kept as history only

Three evidence levels are used everywhere: **(1) Implemented and locally tested** (PGlite SQL tests, mock-client/jsdom tests, build) · **(2) Verified against real Supabase** · **(3) Verified in production**. In this repository's sandbox, levels 2 and 3 were **never reached for anything** — no real Supabase project or Cloudflare deployment was reachable. Every row below is therefore level 1 at most. **Verdict: NOT RELEASE-READY** until the operator runs the staging checklist in `PRODUCTION_SYNC.md` and records results.

| Module | Level 1 (local) | Level 2 (real Supabase) | Level 3 (production) |
|---|---|---|---|
| Catalog, admin products/categories/pricing, seller flows, create_order/cancel/expire | yes | NOT VERIFIED | NOT VERIFIED |
| Shared CMS / fonts / contact, dashboard, sellers, team, outfits, comments, visits | yes | NOT VERIFIED | NOT VERIFIED |
| Favourites, saved looks, cart (`replace_my_cart`), order history | yes | NOT VERIFIED | NOT VERIFIED |
| Wardrobe (rows + private bucket `wardrobe-photos` + `user_wardrobe_state`), non-destructive import of browser data | yes (SQL isolation + mock client) | NOT VERIFIED (Storage API/signed URLs never exercised) | NOT VERIFIED |
| Saved addresses (`/account/addresses/`) | yes | NOT VERIFIED | NOT VERIFIED |
| Password reset, new password, change e-mail (`/auth/forgot/`, `/auth/reset/`, `/account/settings/`) | mock client only | NOT VERIFIED (needs Auth redirect URLs allow-listed + SMTP) | NOT VERIFIED |
| Admin order detail + cancel (pending_payment only) | yes | NOT VERIFIED | NOT VERIFIED |
| Refund workflow: request → admin approve/reject (status only) | yes | NOT VERIFIED | NOT VERIFIED |
| Logistics: shipment list, tracking edit, delivery confirmation, customer tracking | yes | NOT VERIFIED | NOT VERIFIED |
| Finance dashboard (payments, revenue, commissions, refunds, settlements, reconciliation) — read-only, DB-backed | yes | NOT VERIFIED | NOT VERIFIED |
| Payment boundary (Edge Functions `payment-initiate`/`payment-callback`, idempotent settlement, server-side verify) | yes, with a fake provider inside the unit test only | NOT VERIFIED | NOT VERIFIED |

## Still NOT implemented (honest list)
1. **No live payment provider.** `supabase/functions/_shared/adapters.ts` is intentionally empty → initiation answers 503 `PROVIDER_NOT_CONFIGURED`. Nothing can be paid, and no order can become `paid`, until an operator writes an adapter and sets secrets (`docs/PAYMENT_INTEGRATION.md`).
2. Refund **payout** (an approved refund is never marked `refunded` by the app) and **settlement creation / payout** to sellers have no workflow; finance shows only what exists in the tables.
3. External logistics provider (no courier API); shipments are created by sellers, delivery is confirmed by admin.
4. Admin order status changes other than cancel (pending_payment) and delivery confirmation.
5. Legacy `/admin/cms/*`, `/admin/updates` snapshots, price history are browser-only and clearly labelled (hidden from the menu in Supabase mode); recently-viewed list is intentionally local.
6. Browser end-to-end tests (Playwright) were not run — no real backend or browser infrastructure in the sandbox. Desktop/mobile visual regression was not performed.
7. Next.js 16 upgrade not done (see below). `npm audit`: 0 vulnerabilities after the `overrides.next.postcss = $postcss` change (Next 15.5.29 pins postcss 8.4.31; the override makes it use the project's 8.5.x; production build + export verification pass). This is build-time tooling; it was not exercised on Cloudflare.

## Defects found and fixed during v7.5 (local evidence only)
- Admin finance/logistics pages were placeholders → replaced with DB-backed pages (tests updated; the old "placeholder is honest" test was replaced, not weakened).
- New `addresses_guard` trigger rejected a legacy test fixture (1-char city/address) → fixture corrected, trigger unchanged.
- A raw `<a href="/auth/login/">` in the wardrobe page would ignore the `/setchi` base path (caught by `ci-scripts.test.ts`) → replaced with `next/link`.
- `npm audit` PostCSS advisories (Next bundles 8.4.31) → `overrides.next.postcss = "$postcss"`; audit 0, build/export OK.
- Release cleanup removed byte-identical duplicate style-advisor sources/tests and applied patch artifacts.

---


> **HISTORICAL — everything below this line predates v7.5, is kept for traceability only, and may state things that are no longer true (e.g. "no refund workflow", "admin pages are browser-local", "wardrobe is per-browser"). Use the status section above.**

# Phase 12 — findings
- **Fixed:** admin products lived only in localStorage (invisible to other users, not authorized, not transactional). Replaced by role-checked RPCs; local code path deleted.
- **Found while testing (my own mistakes, fixed):** variant removal checked order history before reservations (a reserved+ordered variant was silently hidden) — now hidden only after the order check, reservation counts stay untouched; bulk price/increase could produce prices that are not whole toman (the storefront drops such variants) — all results and saved prices must now be multiples of 10 IRR; two test-ordering mistakes in my own SQL tests.
- **Not verified:** everything against a real Supabase project (see `ADMIN_PRODUCTS.md`).

# Phase 11 — findings (each fixed + covered by a test unless marked)

| ID | Finding | Fix | Evidence |
|---|---|---|---|
| A1 | Seller policy `inventory_write (for all)` allowed DELETE; trigger ignored DELETE and `variant_id` changes | insert/update policies only; trigger covers DELETE, `variant_id`, `reserved`, `quantity<reserved` | storefront.test.ts "inventory integrity" |
| B1 | Product/image/variant read policies ignored seller status (a suspended seller's active products stayed readable via the API) | `seller_is_listed()` in the three policies | storefront.test.ts "seller visibility" |
| B2 | `claim_seller_role`, `register_seller`, trigger functions executable by anon (revoke gap) | explicit REVOKE/GRANT; allow-list test | storefront.test.ts "EXECUTE allow-lists" |
| B3 | Some definer functions had no pinned `search_path` | DO block pins all; test enumerates `pg_proc` | storefront.test.ts |
| C1 | Cart + idempotency key cleared before the status read succeeded → lost confirmation | read back first; recovery record; retry; lookup | online-order.test.tsx |
| D1 | DB allowed price 0 while payment/ledger require > 0 | reject zero price in DB, `create_order`, search, catalog mapper | storefront.test.ts, catalog-client tests |
| 3A | IndexedDB write resolved on request success, not commit | resolve on `complete`; error/abort handled | storage.test.ts |
| 3B | Backup creation failures ignored; partial restores reported as success; full restore kept stale keys; weak JSON validation | see CHANGELOG | updates.test.ts |
| 4A | Registration trimmed the password, login did not | exact-as-typed + legacy trimmed fallback | user-auth.test.ts |
| 5 | Comment writes ignored failures and reported success | accurate results + UI errors | comments.test.ts |
| 6 | Colour bonus depended on item order; clashing shoe (score 0) and outer layer accepted; inconsistent thresholds | symmetric bonus; compatibility required; `MIN_SHOE_SCORE`/`MIN_OUTER_SCORE` | engine.test.ts (note: the pairwise colour table itself was already direction-agnostic; the asymmetry was in the secondary-colour bonus) |
| 7 | Search: submit+debounce duplicate, stale/late pages, mixed pagination, unbounded offset, no indexes, demo/DB price semantics differ | see CHANGELOG | page.test.tsx, search.test.ts, storefront.test.ts |
| 8 | About image had no fallback and used an external default | local fallback component | AboutImage.test.tsx |
| 4B | Admin session never re-validated after load | focus/visibility/5-min re-check, fail closed | layout.test.tsx |

## Found while testing (my own mistakes, fixed)
- A first version of the `storefront_stock` view filtered on price; it broke the column-type upgrade test → the view is price-independent.
- `seller_is_approved()` also requires ownership, so public reads need the separate `seller_is_listed()`.
- A comments test file was overwritten by accident and restored from the earlier package (its original test is kept).

## Still not secure / not verified (do not read the above as "secure")
- Admin panels other than login (products, content, finance, logistics, pricing, team, fonts, outfits, categories, CMS) still operate on **browser-local data**. In Supabase mode a banner says so; they are not a real backend and are not protected by RLS.
- Comments, favorites, wardrobe, saved outfits are browser-local.
- No payment gateway, no refunds, no scheduled expiry unless you enable `pg_cron`/Supabase Cron yourself.
- Nothing was verified against a real Supabase project.

# Phase 10 — findings
| # | Issue | Root cause | Status |
|---|---|---|---|
| 1 | Admin login rejects the password | Local demo has no default password; the stored value is per-origin (set on another domain/profile = not found) and the failure message hid that; trim asymmetry between set/verify; weak handling of malformed records. I could not see the user's browser, so the exact trigger in their case is **inferred**, not reproduced. | Local flow fixed and tested; real fix for production = Supabase Auth admin login (implemented, fake-client tested) |
| 2 | Password toggle | missing | Implemented, jsdom-tested |
| 3 | Empty hero | external hot-linked image + empty/invalid stored value → grey placeholder | Fixed, jsdom-tested; visual quality not seen in a browser |
| 4 | No search | missing | Implemented (DB RPC + demo local) |
| 5 | Font 404 | hardcoded `/setchi/fonts/…` and the files never existed | Fixed; verified in emitted export for both base paths |

Security notes: admin Supabase mode removes localStorage as the gate, but admin page DATA is still browser-local (demo stores) — only DB-side operations are protected. Search RPC is SECURITY DEFINER with fixed search_path and returns ids only; inputs are length-capped and LIKE-escaped.

# Phase 9 — findings

## P1 (fixed) — stock counters readable by customers
`inventory_read` let anon/customers select `quantity` and `reserved` of every active variant (Phase 8 only restricted *which* rows). Fixed by migration 20261219: customers read only `available` through `storefront_stock`; the table is owner/admin-only. Evidence: 8 SQL tests (PGlite, simulated roles via `set role` + `request.jwt.claim.sub`) — NOT real PostgREST/JWT.

## RLS security report (PGlite roles; real-JWT verification pending)
| Actor | Proven by test (local) | Real Supabase |
|---|---|---|
| anon | no `inventory` privilege; sees only active/approved catalog; no orders/profiles | not run |
| customer | reads `available` only; cannot write catalog/inventory/orders directly; only own orders/profile; no role escalation (`profiles` role not writable) | not run |
| seller | own shop's products/inventory only; may edit own `quantity`, not `reserved` | not run |
| admin | all inventory with counters | not run |
Earlier suites (rls 30, commerce 74) re-run green after the `rls.sql` change.

## Admin panel — security architecture comparison (decision document; admin NOT rebuilt)
Today: `src/lib/admin-auth.ts` keeps accounts/sessions in localStorage → **not a security boundary** (the UI says so). It must never be called authentication.

| | Option 1: Supabase Auth + RLS + role-checking RPCs | Option 2: Edge Functions with server-side authorisation |
|---|---|---|
| How | Admin signs in with Supabase Auth; `profiles.role='admin'` checked by `is_admin()` in RLS and SECURITY DEFINER RPCs | Browser calls functions with the user's JWT; the function verifies role and uses `service_role` server-side |
| Pros | No extra server; works with static export; policies already exist and are tested; least privilege per table; cheap | Can hold secrets (payment provider, SMS), do multi-system work, rate-limit, audit centrally |
| Limits | Logic must fit SQL/RPC; no secrets; hard to call third parties | More code, deploy pipeline, cold starts, `service_role` blast radius if a function is buggy |
| Cost/complexity | Low–medium (admin pages move from localStorage to PostgREST/RPC calls) | Medium–high (new runtime, secrets, monitoring) |
| Static-export fit | Full (client talks to Supabase directly) | Full (functions are external endpoints) |
| Security level | High if RLS/RPC are correct (needs real-JWT verification) | High, but only as good as each function's checks |
| Page changes | `admin/login` → Supabase Auth + role check; each admin page → table/RPC calls; remove local stores for real data | Same plus an API layer per operation |
**Recommendation:** Option 1 for admin CRUD/moderation/seller approval (reuse existing RLS + `is_admin()` RPCs, add admin RPCs where a table policy is too broad), and Option 2 only for what needs secrets or callbacks (payment initiation/callback, notifications). Until then local admin must stay clearly labelled demo-only (existing banner) and must not be deployed as a real admin.

# Phase 8 — storefront ↔ Supabase

## Data truth vs display-only (database mode)
| Database truth (never overridden locally) | Display only |
|---|---|
| which products exist/are visible (RLS + `status='active'` + approved seller) | titles, descriptions, tags, image URLs, category label, shop name |
| variant ids, size/colour, **price (IRR→toman once)**, sellable stock (`quantity − reserved`) | the "from" price on cards, the price snapshot stored in a cart line |
| order totals, shipping, code, status (`create_order` response / `orders` row) | the cart's own totals (approximate) |

## Findings (all reproduced by a test first, then fixed)
1. **P1** Success screen unreachable after an online order (`clearCart` → empty-cart branch). Fixed.
2. **P2** Double-click guard was state-only → 3 parallel requests. Fixed with a ref guard (the idempotency key already prevented duplicate orders).
3. **P1 (RLS)** `product_variants_read` / `inventory_read` exposed deactivated variants of active products. Corrective migration 20261218 + `rls.sql`.
4. **P1** `updateVariant` kept a stale `variantId` for another size/colour (would have ordered the wrong variant). Fixed.
5. **P2** Cart ordered with the stored `variantId`/price. Now resolved from the live catalog each time.
6. **P2** `LiveProductPrice` keeps its first price in state, so it can not show per-variant prices; database products use a plain price element.
7. **P2** Supabase hides "already registered" (user with empty `identities`) when e-mail confirmation is on → handled; `signOut` could leave the session after a network error → `scope:"local"`.

## Security review (Part 6)
- `service_role`: not in `src/` or `out/` (grep). Browser uses the anon key only.
- Role: only `profiles.role`; sign-up metadata carries a display name only; a forged localStorage demo session is ignored when Supabase is configured (tested).
- Customers can not write products/variants/inventory/orders (tested under role `authenticated`), can not read private seller columns (`phone`, `payout_info`, `legal_info`), and orders exist only through `create_order` (server price; forged `price` fields in the payload are ignored — tested).
- **Accepted trade-off:** `inventory.quantity` and `reserved` of active variants are readable by customers (needed for stock display). This reveals reservation activity. A stock view/RPC returning only `available` would remove it (see REMAINING_ISSUES).

## Known gaps
Admin auth is still browser-only; payments are not implemented; outfits / favorites / try-on / wardrobe / style assistant still read the local sample catalog (items added from there have no `variantId` and are not orderable online — the cart says so).


# BUG_REVIEW — round 5

Legend: CONFIRMED (reproduced in source and fixed) · ALREADY-OK (previous fix verified by tests run this round) · OPEN · FALSE-POSITIVE · LIMITATION

## Previously fixed items (re-verified by running the full test suite, 317 tests, not by trusting old reports)
| ID | Result | Evidence |
|---|---|---|
| A1 snapshots | ALREADY-OK | `src/lib/order-flow.test.ts` |
| A2 mobile | ALREADY-OK, **changed**: heuristics removed (they rejected valid numbers) | `phone.test.ts`, SQL tests |
| A3 no `totalPrice` | ALREADY-OK | `cart-stock.test.tsx` |
| A4 MAX_LINE_QUANTITY=10 | ALREADY-OK | same |
| A5 invalid stock | ALREADY-OK for catalog; **cart side was missing** (4.3) | |
| A6 Crockford codes | ALREADY-OK (50k draws, no collision) | `order-flow.test.ts` |
| B IRR/toman | ALREADY-OK | `money`, SQL bigint tests |
| D1 no direct seller insert | ALREADY-OK | `rls.test.ts` |
| D4 reservation/cancel/expire/confirm | ALREADY-OK on PGlite (sequential) | `commerce.test.ts` |
| CSV, seller RPCs, server-side order | ALREADY-OK | tests |

## Reported items
| Item | Classification | Status |
|---|---|---|
| 4.1 confirmSent legacy fallback | CONFIRMED bug | fixed + 6 tests |
| 4.2 DB mobile validation | CONFIRMED gap | fixed + 28 SQL tests |
| 4.3 stock in CartContext | CONFIRMED bug | fixed + 8 tests |
| 5.1 no scheduler | CONFIRMED | migration + log + tests; **not verified on real Supabase** |
| 5.2 UI does not call create_order | CONFIRMED | client + button added; **blocked end-to-end** because the storefront catalog is local (no DB variant uuids) and storefront login is local (`user-auth`), not Supabase Auth |
| 5.3 no gateway | CONFIRMED | interface + verification logic + SQL attempt table; **no provider, no HTTP callback endpoint** (static export has no server). Unconfigured. |
| 5.4 real Supabase validation | LIMITATION | no credentials; not run |
| 5.5 concurrency | LIMITATION | not run; PGlite is single-connection. Locks/`skip locked`/unique keys exist but are unproven under concurrency |
| 6 admin on localStorage | CONFIRMED architectural | NOT fixed (needs a server runtime; Next static export has none). Demo banner added |
| 7 Seller Center UI placeholder | CONFIRMED | NOT done |
| 8.1 returns/refunds | CONFIRMED gap | NOT done |
| 8.2 ledger | CONFIRMED gap | payment journal + immutability + reconcile done; refund/settlement journals not posted by any flow |
| 8.3 category commission | UNCONFIRMED requirement | not implemented: DB uses `sellers.commission_pct` snapshot; `config.ts` says "category_based_snapshot". Owner must decide |
| 9 cart persistence | CONFIRMED gap | NOT done |
| 10 formatPrice | CONFIRMED (number only) | fixed |
| 11 CMS basePath | CONFIRMED | fixed + 22 tests |
| 12 PBKDF2 on main thread | **FALSE-POSITIVE (by code reading)**: `password.ts` uses async `crypto.subtle.deriveBits`, executed off the main thread by the browser. Not benchmarked on a low-end device | no change |
| knip | not run — blocked by the environment's safety check | |
| npm audit | 2 findings (1 high, 1 moderate), both PostCSS inside `next`; fix = `next@16` (breaking) | not applied |
| Browser E2E | not added — installing `@playwright/test` was blocked by the safety check | |


# Round 6
| Item | Classification | Evidence / result |
|---|---|---|
| create_order idempotency race | **CONFIRMED** (real PG: unique violation for losers, 2/8 tests failed before fix) | fixed with advisory xact lock; 14/14 real-PG tests, 3 repeated runs |
| settlePayment finalises on browser claim | **CONFIRMED** (code: `nok/cancelled` -> `settleAttempt` without `verify`) | fixed: only provider decides; non-authoritative failure -> pending |
| callback origin | The endpoint that would receive callbacks does NOT exist yet (static export, no Edge Function). Trigger sources are untrusted by design now: the request has no verdict field and every unsettled attempt is verified server-to-server. Endpoint authentication (`PAYMENT_CALLBACK_SECRET`) is a to-do and only reduces load, it is no longer a correctness requirement | |
| Expired order payable before sweep | **CONFIRMED** (found while checking part 3: `confirm_order_paid` ignored `expires_at`) | fixed (time-based) |
| Wrong amount marked `failed` | **CONFIRMED** inconsistency (money moved, attempt final-failed) | now `review` |
| Transient inquiry failure releasing stock | NOT a bug: `settlePayment` never touches stock; only `expire_pending_orders` (time-based) releases it | tests |
| Double journal for one payment | Not reproducible: `post_journal` key + advisory lock; 8 parallel duplicates -> 1 journal | real-PG test |
| Deadlock risk between new lock and inventory locks | Not found: advisory lock is always first; paths holding order/inventory locks never wait for it | reasoning + 3x real-PG runs |


# Round 7
| Item | Classification | Result |
|---|---|---|
| `create_order` key optional (NULL accepted, no lock for key-less requests) | **CONFIRMED** | key mandatory; lock for every valid request. Blank check initially used `btrim` (spaces only) — a test with tab/newline keys exposed it; now regex-based |
| Same key + different payload returned the old order | **CONFIRMED** | `request_hash` (sha256 of canonical validated payload, prices excluded) compared after the lock; mismatch → `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` |
| Legacy orders without hash | LIMITATION by design | old replay behaviour kept (cannot compare) |
| `hash` stores personal data? | Only a sha256 digest is stored, not the payload. A digest of low-entropy data (phone+name) could be brute-forced by someone with DB read access who already has `address_snapshot`, so it adds no new exposure | |
# Round 7b — external audit findings (SETCHI_12_DOMAIN_AUDIT.md), verified against source
| Finding | Verdict | Action |
|---|---|---|
| P0 MIGRATION_GUIDE omitted 20261216 | **CONFIRMED** | guide rewritten with the full order |
| P1 stale 12_DOMAIN_EVALUATION / BUG_REVIEW / mismatching docs | **CONFIRMED** | evaluation rewritten, round 7 added here |
| P1 client does not map P0409 | **CONFIRMED** (generic retryable) | new non-retryable kind `conflict`; `IDEMPOTENCY_KEY_REQUIRED` → validation; tests added |
| P1 no `engines.node` | **CONFIRMED** (jsdom needs ^22.22.2) | `engines.node >=22.22.2` + `.nvmrc`; CI uses "22" (resolves to latest 22.x) |
| P2 external Unsplash images, nearly empty `public/` | **CONFIRMED**, prototype limitation | not changed (needs licensed assets decision) |
| Seller pages "mostly placeholder", auth local, admin localStorage, no provider/refund workflow | already tracked as open blockers | unchanged |
Audit's own limits: it could not run npm ci (Node 22.16.0 < 22.22.2 — consistent with the engines finding), so it did not reproduce tests.

# Phase 13 — static-export and category consistency audit (2026-12-18)
- **Fixed in code:** the admin category manager now reads/writes `public.categories` under the existing `categories_admin` RLS policy whenever Supabase is configured; browser-local category storage remains only in explicitly labelled demo mode. A delete blocked by a product foreign key is surfaced instead of pretending it succeeded.
- **Fixed in code:** database product detail pages now display the database category's Persian label (`categoryFa`) rather than falling back to the local built-in category dictionary (which does not contain custom database categories).
- **Not verified:** TypeScript, lint, Vitest and static export could not be run in this environment. `npm ci` timed out; available Node is 22.16.0 while the project and jsdom require >=22.22.2.
- **Production blockers remain:** seller center is placeholder; payment/refunds are absent; several CMS/admin modules remain browser-local; no end-to-end test against Cloudflare + Supabase Auth/PostgREST/Storage has been performed. See `REMAINING_ISSUES.md` and `PRODUCTION_READINESS.md`.
