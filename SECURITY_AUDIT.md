# SETCHI V7.1 — Seller system security audit

Scope: GitHub `main`/v7 seller system (`20261227_seller_system.sql` and everything it touches). Method: source inspection first, then a failing test per suspected issue ("red"), then a forward migration ("green").
**Verification level: local simulation only (PGlite 17 with a fake `auth.uid()` and a fake `storage` schema). Production Supabase (PostgREST, Storage service, real JWTs) and Cloudflare were NOT reachable and are NOT VERIFIED.**

## 1. Write/read/approve paths for seller products (dependency map)
| Path | Mechanism | Guard |
|---|---|---|
| Seller creates/edits product | RPC `seller_save_product` (transactional) — the only path the UI uses | in-function validation |
| Seller direct INSERT/UPDATE on `products` | PostgREST + RLS `products_seller_insert/update` | trigger `products_guard_seller_changes` (**hardened in 20261228**) |
| Variants / inventory / images direct writes | RLS policies + triggers `inventory_guard_reserved`, `images_guard_seller_changes` (**hardened**) | |
| Submit for review | `seller_submit_product` or UPDATE status → `pending_review` | trigger (**completeness rules added**) |
| Activate / reject | `admin_review_product` (admin only; **completeness check added**), `admin_set_product_status`, `admin_save_product` | `_admin_guard` / `is_admin` |
| Seller orders | `seller_list_orders`, `seller_dashboard_stats`, direct reads of `seller_orders`/`order_items` (RLS `*_party`) | **now paid-states only** |
| Storage | policies on `storage.objects` for bucket `product-images`, path `sellers/<own seller id>/…` | verified |
Frontend (`src/lib/seller/client.ts`) uses only RPCs for product/order operations; the only direct table write is `updateStore` on `sellers` (guarded by `sellers_guard_protected_columns`).

## 2. Findings
| ID | Severity | Finding | Where | Status |
|---|---|---|---|---|
| F-01 | **High** | Direct PostgREST INSERT/UPDATE could create or move a product to `pending_review` with no category, image or priced variant, bypassing `seller_save_product`/`seller_submit_product` validation | `products_guard_seller_changes()` | **Fixed** (20261228): API INSERT must be `draft`; every submission transition (draft/rejected/inactive → pending_review) requires title ≥2 chars, category, ≥1 image, ≥1 active variant with price>0. Auto-demotion active→pending_review is exempt. |
| F-02 | Medium | `external_ref` (marker for sample/internal rows) could be set by a seller on INSERT (UPDATE was already immutable) | same | **Fixed**: non-admin API INSERT requires NULL; UPDATE immutability kept. Admin/service/internal inserts unchanged. |
| F-03 | Medium | Sellers saw their rows of **unpaid / cancelled** orders (`o.status <> 'pending_payment'` excluded only one state; RLS `seller_orders_party`/`order_items_party` had no status condition at all) | `seller_list_orders`, `seller_dashboard_stats`, 2 policies | **Fixed**: visible states = `paid, processing, partially_shipped, shipped, delivered, refunded, partially_refunded` via helper `_order_is_paid_state` (only answers for orders the caller sells in). `cancelled` and `pending_payment` hidden (cancel only ever happens to unpaid orders in this schema). |
| F-05 | Low–Medium | Direct `product_images` rows accepted arbitrary URL / `storage_path` (e.g. another seller's folder, `javascript:` URL) | `images_guard_seller_changes()` | **Fixed**: URL must be `https://…` or `/…`, ≤2048, no whitespace; storage_path must be `sellers/<own seller id>/<uuid>.(jpg|png|webp)`; `product_id` immutable. |
| F-06 | Low | Admin could approve an incomplete product | `admin_review_product` | **Fixed** (category, image, priced active variant required; Persian error, errcode 22023). |
| F-10 | Low (hygiene) | RLS helper functions had implicit `PUBLIC` EXECUTE | `is_admin, is_not_banned, my_is_banned, my_role, owns_seller, seller_is_approved, seller_is_listed` | **Fixed**: PUBLIC revoked, anon+authenticated granted explicitly (RLS needs them). |

Suspected but **invalid** (verified against code): SECURITY DEFINER functions without `pg_temp` in `search_path` — already pinned `public, pg_temp` by `20261221`; forged `seller_id` on INSERT — already blocked by `seller_is_approved(sid)` requiring ownership.

## 3. SECURITY DEFINER audit result (local DB, all functions enumerated by the regression test F-04)
- Every SECURITY DEFINER function has `search_path = public, pg_temp`.
- EXECUTE: PUBLIC revoked everywhere; anon allow-list is explicit and asserted by test (RLS helpers, storefront/search/`create_order` family as designed).
- `claim_seller_role`, `get_seller_private`, `expire_pending_orders`, `_admin_guard` guard themselves in-body (checked behaviourally: anon/customer calls refused).
- Roles come from `public.profiles.role`, never from JWT metadata; role escalation by a customer (`update profiles set role=…`) is blocked (tested).
- No dynamic SQL taking user input found in the audited functions. No cross-seller access: every seller RPC resolves the seller from `auth.uid()`.

## 4. RLS / Storage (Seller A vs Seller B) — tested locally
A cannot read B's draft products, cannot update/delete them, cannot read B's `seller_orders`/`order_items`; unapproved and banned sellers are refused by seller RPCs; storage policies (actual expressions, evaluated against a fake `storage.objects`) deny INSERT/UPDATE/DELETE under `sellers/<B>/…`; customers cannot read private seller columns (`get_seller_private`, sellers' protected columns).

## 5. Remaining risks (not fixed — deliberate or out of scope)
1. **Customers can read `commission`/`seller_net` of their own `seller_orders` rows** (pre-existing; needs a view or column grants — not changed to avoid breaking checkout/order pages).
2. **Partial refunds are not netted**: schema has no per-seller refund amount. `partially_refunded` orders are shown as paid-ever; seller stats may over-count. Needs a schema change (refund ledger).
3. Supabase default grants give `anon`/`authenticated` full table privileges; **RLS is the only guard** on tables. Drift audit reports unexpected grants.
4. `brand_id`, tags, fabric etc. stay seller-editable on drafts (not security-critical).
5. Admin-cancelled **paid** orders are hidden from sellers (cancel is modelled as unpaid-only; if that changes, revisit `_order_is_paid_state`).
6. A lost network response in `seller_save_product` can leave a duplicate draft (idempotency key only on the product id once created).
7. Drift-audit expression hashes are only exact when production runs the same PG major (17); otherwise they degrade to `MANUAL_CHECK`.
8. **Nothing here is verified on real Supabase** (PostgREST column/role behaviour, Storage service, JWT claims, pg version, extensions). Staging rehearsal is required.

## 6. Production-ready?
**No — NOT VERIFIED.** Local regression tests pass, but production Supabase and Cloudflare were unreachable (agent proxy 403). Do not treat this as release-ready until `PRODUCTION_DRIFT_AUDIT.sql` has been run on production, the migrations rehearsed on a staging branch, and the manual checks in `PRODUCTION_SYNC.md` completed.
