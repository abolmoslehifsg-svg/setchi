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

---


> **HISTORICAL — everything below this line predates v7.5, is kept for traceability only, and may state things that are no longer true (e.g. "no refund workflow", "admin pages are browser-local", "wardrobe is per-browser"). Use the status section above.**

# Update — Phase 12
**Closed in code (simulated only):** admin product CRUD, variants, stock, images and bulk pricing run through authorized PostgreSQL RPCs; storefront reads the same rows.
**Still OPEN:** (1) nothing was run against a real Supabase project (PostgREST embed syntax, JWT, Storage service/policies) — follow `ADMIN_PRODUCTS.md` manual procedure; (2) other admin pages (content, finance, logistics, team, CMS, outfits, categories, fonts, stats) are still browser-local; the admin *category* page edits local categories, whereas the product form uses database categories; (3) removed local features (price history, "sell 1", reset); (4) sellers' own product-management UI is unchanged; (5) no payment gateway/refunds; (6) `npm audit`: 2 advisories (PostCSS inside next; fix needs next@16).

# Update — Phase 11

**Closed in code (verified on PGlite/PG16/jsdom only):** inventory delete/identity protection, seller-status visibility, zero-price rule, definer hardening, checkout recovery, IndexedDB commit handling, backup/restore validation and rollback, comments persistence results, local password policy, wardrobe scoring, search races/offset/indexes, About image fallback, admin session re-validation.

**Still OPEN production blockers**
1. Supabase backend is not deployed/verified (tables/migrations were absent when last observed; Cloudflare had only `NEXT_PUBLIC_BASE_PATH` and `NODE_VERSION`). Operator task — see SETUP-FA / MIGRATION_GUIDE.
2. Admin business pages (products, content, finance, logistics, pricing, team, CMS, outfits, categories, fonts) are browser-local demo data; moving them to the backend (tables + RLS/RPC) is not done.
3. No payment gateway; no refund/paid-order cancellation workflow; expiry runs only if `pg_cron` is enabled.
4. Favorites, wardrobe, saved outfits, comments are per-browser; no account sync.
5. Seller Center and order history exist only as far as the pages in `src/app/seller` and the cart confirmation go; nothing was verified against a real project.
6. `npm audit`: PostCSS inside `next` (fix requires next@16, breaking).
7. `pg_trgm` index and real-Supabase grants unverified.

# Update — Phase 10
- Admin pages still store their data in the browser; Supabase-mode login protects entry only. Migrate pages to RLS/RPC (see Phase 9 comparison). Critical.
- Search: no trigram index (fine for small catalogs; add `pg_trgm` + GIN when large); not run on a real Supabase/PostgREST (RPC exposure, `categories` read for the filter unverified).
- Hero artwork is an illustration, not photography — replace `src/assets/hero-outfit.svg` with brand photography when available (admin can also set an image URL/upload).
- Product images/category tiles still use external Unsplash URLs (SafeImage fallback only).
- Cloudflare Pages: not deployed/tested; needs build env `NEXT_PUBLIC_BASE_PATH` empty and Supabase redirect URLs for the new domain.
- No real-browser/mobile visual test performed.

# Update — Phase 9 (status of every earlier item)

Phase status: **implemented but unverified** (no real Supabase access).

| # | Item | Real status now |
|---|---|---|
| 1 | No Supabase staging run (Auth, PostgREST embedded select, redirect URL, RLS with real JWT, migrations on fresh/legacy DB, pg_cron, 15-step checkout) | **OPEN, critical.** Runbook in `SETUP-FA.md` §Phase 9. Nothing was run here. |
| 2 | No payment | OPEN, critical (unchanged). |
| 3 | Admin authorisation browser-only | OPEN, critical. Recommended path: Supabase Auth + RLS/RPC (BUG_REVIEW comparison). Local admin is demo-only (banner exists). |
| 4 | Other pages use the local sample catalog | OPEN, high. |
| 5 | Stock counters readable by customers | **CLOSED in code/SQL tests** (20261219 view). Not verified through real PostgREST. |
| 6 | No order history / saved addresses | OPEN, medium. |
| 7 | External Unsplash images, no storage | OPEN, medium. |
| 8 | WhatsApp/Telegram flow only for DB lines in database mode | OPEN, low/decision. |
| 9 | No password reset / change e-mail | OPEN, medium. |
| 10 | Browser E2E, `knip` blocked by environment | OPEN. |
| 11 | pg_cron on a real project | OPEN (unverified); fallback: scheduled Edge Function calling `run_expire_pending_orders()`. |
| 12 | Refunds/returns, seller center UI, review-state attempts without resolution | OPEN (unchanged, see earlier lists). |
| 13 | Supabase linter will flag the intentional security-definer view `storefront_stock` | New, documented, accepted. |
| 14 | Catalog uses 2 requests (products + stock view); the two can be momentarily inconsistent | New, low; stock is advisory, `create_order` decides. |
| 15 | `npm audit`: PostCSS in `next` (now rated high), fix needs next@16 | OPEN, out of scope. |

Earlier lists (rounds 1–8) below are kept for history; where they contradict this table, this table wins.

# Update — Phase 8

Closed or reduced: former A2 (storefront not connected) is **implemented but unverified against a real Supabase project**; Users & Auth now use Supabase Auth.

New / still open after Phase 8 (priority order):
1. **No Supabase staging run.** Unverified against real PostgREST/Auth: the embedded select (`seller:sellers!inner(...)` + filter `seller.status`), inventory embed shape (object vs array is handled), e-mail confirmation + redirect URL (must be listed under Auth → URL configuration), rate limits, cookie/session behaviour on the real domain. Run the checklist in `SETUP-FA.md` §Phase 8 before any release decision. Critical.
2. **No payment**: orders stay `pending_payment` and expire. Critical (unchanged).
3. **Admin authorisation is browser-only** (unchanged). Critical.
4. **Other storefront pages still use the local sample catalog** (outfits, favorites, try-on, style assistant, recommendations, wardrobe). In database mode their products are not DB variants. High.
5. **Stock exposure**: customers can read `quantity`/`reserved` of active variants. Add a view/RPC returning only `available`. Medium.
6. **No "my orders" / order history page**; status is read once on the success screen. No saved addresses (`addresses` table unused by the UI). Medium.
7. **Sample images are external Unsplash URLs**; no image upload/storage. Medium.
8. WhatsApp/Telegram flow in database mode only works for lines that exist in the database catalog. Low/decision.
9. Password reset / change e-mail flows are not built. Medium.
10. Browser E2E, `knip`: still blocked by the environment (ask by name to retry).


# REMAINING_ISSUES (priority order)

## A. Mandatory for an online-commerce release — all still OPEN
1. **Admin authorisation is browser-only** (`src/lib/admin-auth.ts`, `src/app/admin/layout.tsx`): editing localStorage grants admin UI. Needs a server runtime (or Supabase Auth + RLS-only admin, with the admin UI talking to the DB) — architectural; static export cannot enforce it. Critical.
2. **Storefront is not connected to the database**: catalog, users and cart are local. Online checkout cannot work until products carry `product_variants.id` and customers sign in with Supabase Auth. Critical.
3. **No payment provider**: needs a provider account, server-side initiation (creates `payment_attempts` via `record_payment_attempt`), an HTTPS callback endpoint (Supabase Edge Function wrapping `settlePayment`) and a `PaymentStore` over the service-role client. Critical if online payment is in scope.
4. **No real-Supabase validation and no concurrency tests.** Critical.
5. **pg_cron scheduling unverified on a real project** (extension must be enabled; see MIGRATION_GUIDE). High.
6. **Returns / refunds / paid-order cancellation not implemented**; no refund or settlement journals are posted (`post_journal` is ready). High.
7. **Seller Center UI is mostly placeholder** (RPCs exist and are tested). High.

## B. Conditional / decisions needed
- Category-based commission: confirm the business rule (DB currently snapshots `sellers.commission_pct`).
- Server-side cart persistence; guest-to-user merge.
- `next@16` upgrade to clear the PostCSS advisories (breaking).
- Browser E2E (Playwright) and `npx knip`: both blocked by the environment; ask for them by name to retry.

## C. Optional
- Notifications on order events; PBKDF2 benchmark on low-end phones.


# Update — round 6
Closed: idempotency race (verified on real PostgreSQL), untrusted-callback finalisation, expired-but-unswept payment.
Still open and **blocking release**:
1. No real Supabase/PostgREST validation (auth role/JWT behaviour, pooler) — not tested.
2. No real payment provider and no callback endpoint; `authoritativeFailure` must be set per provider only after reading its inquiry API.
3. `review` attempts (money received, order not completed) have **no refund/resolution workflow** — they are only flagged (`reconcile_ledger`). A customer could be charged for an expired order until someone acts. High.
4. All items of the previous list (admin auth, storefront↔DB, seller UI, returns/refunds, pg_cron verification) remain open.
5. Callback endpoint authentication/rate limiting is not designed yet (settlement triggers a provider call per request).

## Phase 13 audit (2026-12-18)
- Category management now uses Supabase in configured mode; demo mode remains local and is labelled. Existing categories saved only in old browser localStorage are not automatically migrated to Supabase.
- Product detail now prefers the database category label for custom categories.
- Validation of the updated frontend is pending: dependency installation timed out under Node 22.16.0 (project requires >=22.22.2).
