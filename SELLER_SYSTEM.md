# SETCHI — Seller System

## Architecture
- No new server, Edge Function or env var. All privileged logic is `SECURITY DEFINER` Postgres functions that derive the seller from `auth.uid()` (`my_approved_seller_id()`); the browser sends no seller id, role or status that the DB trusts.
- Migration: `supabase/migrations/20261227_seller_system.sql` (apply after `20261226_*`; re-runnable). Manual rollback: `supabase/migrations_down/20261227_seller_system.down.sql`.
- UI (static export, client-side): `/seller/{dashboard,products,products/edit?id=,orders,settings,register,login}`; admin review: `/admin/review/`.

## Workflow
draft → pending_review → active | rejected(+note) ; active/pending/draft/rejected → inactive (seller) ; inactive → pending_review (seller) → active (admin).
Editing an ACTIVE product's title/description/category/price/size/colour/images sends it back to `pending_review` (DB triggers, also for direct table writes). Stock changes never need review; stock cannot go below reserved.

## Database objects
Column `products.review_note`; functions `my_approved_seller_id`, `seller_save_product`, `seller_set_product_inactive`, `seller_list_products`, `seller_get_product`, `seller_list_orders`, `seller_dashboard_stats`, `admin_review_product`; guard triggers on products/product_variants/product_images; policy `products_seller_update` (non-active statuses only); storage policies `product_images_seller_*` limited to `sellers/<own seller id>/`.

## Deploy
1. Supabase SQL editor: run `20261227_seller_system.sql` (after all earlier migrations).
2. Build as before (`NEXT_PUBLIC_BASE_PATH=/setchi npm run build`). No new env vars.
3. Admin approves sellers in the existing admin flow; products via `/admin/review/`.

## Tests
`supabase/tests/seller-system.test.ts` (PGlite; Seller A/B isolation, workflow, re-review, storage policy on a fake `storage` schema), `src/lib/seller/*.test.ts`.

## Known limitations
- Verified only with PGlite + a fake storage schema; not against real Supabase/PostgREST/Storage, and no browser E2E with a live backend.
- Sellers cannot see the buyer's address (by design), so the shipping workflow needs a platform/logistics step outside this panel.
- Sales figures use frozen per-order columns; partial refunds are not netted (the dashboard says so). Payout/settlement is not shown.
- Pre-existing: customers can read their own `seller_orders` rows including commission fields (not changed here).
- Phone is write-only for clients (column grants), so the settings form cannot display it.
- If a save's network response is lost, retrying a NEW product can create a duplicate draft.
- Seller table-write RLS policies remain but are constrained by triggers/status checks.
