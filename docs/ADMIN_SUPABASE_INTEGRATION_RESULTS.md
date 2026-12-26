# Admin / customer / commerce ↔ Supabase — results (v7.5)

Status of production: **NOT VERIFIED.** Nothing here ran against a real Supabase project or Cloudflare. PGlite and mock-client tests are local simulations. Levels: (1) implemented and locally tested, (2) verified against real Supabase, (3) verified in production — only level 1 is claimed below.

## Database-backed (level 1)
| Area | Source of truth | Migration |
|---|---|---|
| Admin auth, products, categories, pricing, review | Supabase Auth + `profiles.role`, RPCs | ≤ 20261224 |
| CMS / fonts / contact | `cms_publish_site_settings` | 20261230 |
| Dashboard, visits, sellers, orders list, team, outfits, comments | `admin_*` RPCs, `site_visits`, `site_outfits`, `style_comments` | 20261231 |
| Favourites, saved looks, cart, order history | `user_outfit_favorites`, `wishlists`, `user_saved_looks`, `carts`/`cart_items`, `orders` | 20261232 |
| Wardrobe items + photos + combos/prefs | `wardrobe_items`, private bucket `wardrobe-photos`, `user_wardrobe_state` | 20261233 |
| Saved addresses | `addresses` (+ `addresses_guard` trigger) | 20261233 |
| Admin order detail / cancel | `admin_order_detail`, `admin_cancel_order` | 20261233 |
| Refund requests and decisions | `request_refund`, `my_refunds`, `admin_list_refunds`, `admin_decide_refund` | 20261233 |
| Logistics | `admin_list_shipments`, `admin_update_tracking`, `admin_confirm_delivery`, `my_order_tracking` | 20261233 |
| Finance (read-only) | `admin_finance_summary`, `admin_list_payment_attempts`, `admin_list_settlements`, `admin_reconcile` | 20261233 |

Payment-moving functions (`confirm_order_paid`, `record_payment_attempt`, `settle_payment_attempt`, `post_journal`, `reconcile_ledger`) stay **service_role only**; a test proves every API role (anon, authenticated, seller, admin) is refused. Only the Edge Functions (`supabase/functions`) may call them.

## Wardrobe data migration
Existing browser wardrobe data (IndexedDB/localStorage) is never deleted. When signed in under Supabase mode the wardrobe page offers "انتقال به حساب"; each photo is uploaded to the private bucket and a row inserted; ids that copied successfully are remembered in `setchi_wardrobe_imported_v1` (bookkeeping), failures are counted and shown, and the local copy stays.

## Still local-only (labelled)
Legacy `/admin/cms/*`, `/admin/updates`, price-change history (browser only, hidden from the admin menu in Supabase mode, banner on the pages), recently-viewed list, demo accounts (only when Supabase is not configured).

## Not implemented
Live payment provider, refund payout, settlement creation/payout, external courier integration, non-cancel admin order status changes. See `REMAINING_ISSUES.md`.

## Manual verification (staging, after backup)
1. Apply `20261229` → `20261233` in order. 2. Run `supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql`. 3. Smoke test with two customers, two sellers, admin, super admin: wardrobe photo is unreadable by the other customer (signed URL for another user's path must fail); address and cart isolation; admin cancel of a pending order releases stock; seller A cannot read seller B orders; refund request → admin decision; delivery confirmation moves the order. 4. Deploy Edge Functions only after an adapter exists. 5. Record results; only then mark level 2/3.
