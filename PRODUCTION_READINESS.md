# Phase 12 update — admin products are database-backed in code; verdict remains **NOT RELEASE-READY**
Reason: the new flows (admin auth by `profiles.role`, RPCs, Storage bucket/policies, storefront read) were verified only on PGlite/PG16/jsdom simulations. Gate: run the manual procedure in `ADMIN_PRODUCTS.md` on staging Supabase and record results.

# PRODUCTION_READINESS — Phase 11 verdict: **NOT RELEASE-READY** (code hardened; backend/auth/payment/deployment unverified)

Gate items still unmet: real Supabase deployment + staging verification of RLS with real JWTs; admin data on the backend; payment gateway; refund workflow; reliable expiry scheduler; Cloudflare environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` in addition to `NEXT_PUBLIC_BASE_PATH`, `NODE_VERSION`). A successful Cloudflare deploy says nothing about the backend.

## Required production environment
| Variable | Value | Notes |
|---|---|---|
| `NODE_VERSION` | `22` (>= 22.22.2) | Cloudflare Pages build |
| `NEXT_PUBLIC_BASE_PATH` | empty for a root domain; `/setchi` only for sub-path hosting | baked in at build |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | public; without it the site runs in demo mode |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon** key | public by design; protected by RLS |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain>` | canonical URLs |
Never set `service_role` anywhere in the front end; never commit `.env.local`. All `NEXT_PUBLIC_*` values are embedded at build time: change → rebuild.

## Operator checklist
1. Create a staging Supabase project; back up. 2. Run SQL per MIGRATION_GUIDE (new DB: `schema.sql`, `rls.sql`, `commerce.sql`, then migrations 20261215, 17, 18, 19, 20, 21, 22 in order). 3. `select name from public.app_migrations order by name;` and confirm. 4. Set the env vars above in Cloudflare Pages and rebuild. 5. Create the first admin by setting `profiles.role='admin'` in SQL (never from the browser). 6. Walk through the manual scenarios in SETUP-FA phase 9 with two real accounts (customer, seller) — not done yet by anyone. 7. Enable Supabase Cron for `run_expire_pending_orders` if you want automatic expiry.

## Authentication modes
- **Supabase mode** (env present): customers and admins sign in with Supabase Auth; role comes from `profiles.role`; the admin layout re-validates on focus and every 5 minutes (fails closed). No admin credential is stored in the browser.
- **Demo mode** (env absent): local accounts/admin in browser storage — **not a security boundary**; clearly labelled in the UI.

## Authorization boundaries (database)
Customers read only active products of approved sellers and the `storefront_stock` view (no quantities); sellers write only their own products/stock (no delete, no reservation edits); orders only through `create_order`/`confirm_order_paid`/`cancel_order`; admin via `is_admin()`; definer functions pinned and allow-listed.

## Order / payment lifecycle
`create_order` (idempotent, server pricing, row-locked reservation) → `pending_payment` (expires after `order_reservation_minutes`) → `confirm_order_paid` (gateway layer; **no gateway exists**) → paid, stock consumed once; `cancel_order` / `expire_pending_orders` release the reservation once. Refunds: not implemented.

# PRODUCTION_READINESS — verdict: **NOT RELEASE-READY** (Phase 9: unchanged — phase implemented but unverified)

Phase 8 note: the customer path (sign-up → real products → variant uuid → pending order) now exists in code and tests. It is NOT a release: (1) no Supabase staging/PostgREST/Auth run, (2) no payment provider — orders stay `pending_payment` and expire, (3) admin authorisation is browser-only, (4) several storefront pages still use the local sample catalog.


## Release gate
| Gate | Result |
|---|---|
| No unresolved critical security vulnerability | **FAIL** — admin auth is client-side (demo) |
| No client-controlled privileged authorisation | **FAIL** — same |
| No duplicate order creation | PASS on real PostgreSQL 16 incl. parallel connections (round 6); NOT on Supabase |
| No known inventory race | PASS for tested scenarios on real PostgreSQL 16 (last unit, shared variant, expiry/cancel races); NOT on Supabase |
| Financial calculations safe | PASS (bigint IRR, checks, immutable ledger for payments) — refunds/settlements not implemented |
| Critical DB operations transaction-safe | PASS on PGlite; not on real Supabase |
| Expiry scheduling configured | PARTIAL — migration provided, unverified on a real project |
| Customers cannot read stock counters | PASS in local SQL tests (view `storefront_stock`); not verified via real PostgREST |
| Production checkout connected | **PARTIAL** — catalog IS connected to the DB in code (Phase 8; stale claim "not connected" removed). Phase 8 wired Auth → DB catalog → variant cart → `create_order` (tested with doubles/PGlite); **never run against Supabase**; no payment step |
| Payment verification real | **FAIL** — no provider |
| Critical automated tests pass | PASS (483/483 incl. 19 real-PostgreSQL; PGlite is not Supabase) |
| Production build | PASS |

## Integrations
Configured: none external. Unconfigured: payment gateway, Supabase staging, pg_cron, notifications.

## Requirement classes
A (mandatory for online commerce): admin server-side auth, catalog/auth connected to DB, payment provider, staging + concurrency validation, returns/refunds.
B (needs credentials/infra): Supabase project, pg_cron, provider merchant id/secret, Edge Function deployment.
C (optional): category commission, cart sync, notifications.

The project is a solid demo/scaffold with a tested database commerce core; it is not a production marketplace yet.


## Update after round 6 — verdict unchanged: **NOT RELEASE-READY**
Improved: duplicate-order race now verified on a real PostgreSQL with parallel connections; payment state can no longer be finalised from an untrusted callback; expired orders are not payable.
Gate changes: "No duplicate order creation" -> PASS on real PostgreSQL (not on Supabase); "No known inventory race" -> PASS for the tested scenarios on real PostgreSQL (last unit, shared variant, payment/expiry/cancel races), NOT yet on Supabase; "Payment verification real" -> still FAIL (no provider); admin auth, catalog/auth connection and refund workflow still FAIL.
Not validated at all: Supabase/PostgREST, pg_cron, any payment provider, browser flows.


## Update after Phase 9 — verdict unchanged: **NOT RELEASE-READY** (implemented but unverified)
Closed: customers can no longer read `quantity`/`reserved` (view + owner/admin-only table, local SQL tests). Reconciled stale rows above (catalog is DB-connected in code; concurrency/order tests exist on real PostgreSQL 16).
Still blocking: no real Supabase validation of Auth/PostgREST/RLS-with-JWT/migrations/pg_cron/checkout (no access in this session); no payment provider; admin auth browser-only (decision: Supabase Auth + RLS/RPC, Edge Functions only for secrets/callbacks); refunds; seller center UI.


## Update after Phase 10 — verdict unchanged: **NOT RELEASE-READY**
Added: search, admin login through Supabase Auth (entry only), local fonts/hero, basePath default for root-domain hosting. Still blocking: no real Supabase/Cloudflare verification, admin data still browser-local, no payment provider, refunds, seller UI. Not safe for production as-is.
