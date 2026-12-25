# SETCHI — Admin panel: Supabase integration audit (BEFORE any code change)

Baseline: v7.3 tree (GitHub main 60c2071 + v7.3 patch). **No code has been modified for this task.**
Method: static reading of every `src/app/admin/**/page.tsx`, its imports, `supabase/rls.sql` and the migrations. Nothing was run against production (not reachable from the sandbox) — so "connected" below means "the code path calls Supabase", not "verified on the real project".
Where the warning comes from: `src/app/admin/layout.tsx` line ~239 (Supabase mode text: login is real, but "page data/operations are still in this browser's memory"). It is accurate today; it must stay until the items marked ✗ are fixed.

## A. Already persisted through Supabase (DB mode) — code-verified, production NOT verified
| Feature | Source | Notes |
|---|---|---|
| Admin login / role | Supabase Auth + `profiles.role` (+ ban check), re-validated periodically; in Supabase mode the session is never read from browser storage | local demo accounts exist only when Supabase is not configured |
| Products (create/edit/status/delete, variants, inventory quantities, images, CSV import, orphan-image listing) | RPCs `admin_save_product`, `admin_set_product_status`, `admin_delete_product`, `admin_list_orphan_images`; read via `listAdminProducts` | admin guard in SQL |
| Pricing & discounts (bulk percent) | RPC `admin_bulk_price` | the "price change history" list is local (see ✗ 7) |
| Categories (list/add/delete) | direct table access under RLS policy `categories_admin` (admin only) | no rename/reorder UI; fine |
| Product review (seller submissions) | RPC `admin_review_product` | |
| Dashboard: product count, stock total | `listAdminProducts` | |
| Site content / fonts / contact | shared CMS (v7.3) | needs migration 20261229+20261230 applied |

## B. Not persisted / not real in Supabase mode (✗ = affects production admin)
| # | Feature | Current data source | Required correction |
|---|---|---|---|
| 1 ✗ | Dashboard: **sales count, revenue, recent sales, top products** | `lib/admin-stats.ts` → localStorage (`setchi_sales_v1`), fed by a manual "فروش ۱" button — not real orders | derive from `orders`/`order_items`/`seller_orders` (paid states only) via a new admin aggregate RPC |
| 2 ✗ | Dashboard: **active sellers** | not shown at all | count `sellers.status='approved'` (same RPC) |
| 3 ✗ | Dashboard: **visits / "active ≈"** | localStorage counters of this browser (`setchi_visits_v1`) | no analytics table exists → show honest "unavailable" (no invented number), unless you want an analytics table (new scope) |
| 4 ✗ | **Orders & sales management** | no admin orders page. `/admin/finance` and `/admin/logistics` are 9-line placeholders (title + one sentence) | read-only orders list/detail for admins: RLS already lets admins SELECT `orders`, `seller_orders`, `order_items`, `payments`; status changes must stay on existing trusted RPCs (no new payment logic) |
| 5 ✗ | **Seller management / approval** | no admin UI and no RPC; approval today = manual SQL. RLS already allows admins to UPDATE `sellers` (status/commission are admin-only via trigger) | admin sellers page (list, approve/suspend, commission) via a small audited RPC `admin_set_seller_status`; sellers keep no owner/admin rights |
| 6 ✗ | **Team (`/admin/team`)** | `lib/admin-auth.ts` → localStorage demo accounts; meaningless (and misleading) when Supabase is on — server role in `profiles` is the only authority | in Supabase mode: list admins from `profiles` (admin-only read) and change roles through an admin-only RPC restricted to the owner/super_admin; hide/replace the local-account UI |
| 7 ✗ | **Price-change history** | localStorage (`setchi_price_changes_v1`) | optional: persist from `admin_bulk_price`/`admin_save_product` into an audit table, or label it "this browser only". Recommend label for now |
| 8 ✗ | **Outfits (`/admin/outfits`)** | `lib/outfits-storage.ts` → localStorage over `data/outfits.ts`; the public carousel reads the same store, so edits never reach other visitors | needs a DB table (no existing one) → new migration + RLS, or keep static and mark the page local-only |
| 9 ✗ | **Legacy CMS `/admin/cms/*`** (pages, posts, menus, media, categories, settings, tools) | `lib/cms/storage.ts` → localStorage | superseded by the Supabase CMS (`cms_pages`, `/p/`). Decide: hide from the menu + label, or migrate pages/menus. Not a CRUD-persistence bug to patch piecemeal |
| 10 ✗ | **Comments moderation** (`/admin/cms/comments`) | `lib/comments.ts` → localStorage (`setchi_comments_v1`); customers' comments are also local per browser | needs a `comments` table + RLS (new) |
| 11 ○ | Updates/backups (`/admin/updates`) | localStorage snapshots of local data | local by nature; label only |
| 12 ○ | Inventory | no standalone page; quantities edited inside the product form (DB) and shown on the dashboard | already DB; no separate work unless you want a stock page |

## C. Security / authorization findings
- Authorization is enforced by the database (SQL guards `_admin_guard`/`_cms_guard`, RLS `is_admin()`); the layout redirect is UX. No `service_role` in `src`/`out` (grep guard clean). Sellers cannot change their own `status`, `commission_pct`, `owner_id` (trigger) nor their role (`profiles_update_own`).
- Owner vs admin: the DB has no separate "owner" role — `super_admin` ≈ `admin` in `is_admin()`. The owner/admin distinction exists only in the local demo (`admin-auth.ts`). "Preserve the existing owner/admin role model" therefore means: keep `super_admin` for owner-only actions (role changes) and add that check in SQL for item 6.
- `/admin/team` in Supabase mode offers local password management that grants nothing but looks like it does (item 6).

## D. Proposed minimal fix plan (awaiting your approval)
1. ONE migration `20261231_admin_dashboard_and_sellers.sql` (+down): `admin_dashboard_stats()` (product/active-seller/paid-order/revenue/inventory aggregates + recent orders, admin-only), `admin_set_seller_status(id, status, commission?)` (admin-only, audited), `admin_list_sellers()`. Reuses existing tables; no new tables.
2. Dashboard reads `admin_dashboard_stats`; visits/active shown as "ندارد/در دسترس نیست"; remove the fake "sale" counters in Supabase mode (kept only in clearly labelled local demo mode).
3. New `/admin/orders` (read-only list + detail) using existing RLS; `/admin/sellers` (approve/suspend); replace the finance/logistics placeholders only with honest "not available yet" text or the read-only views.
4. `/admin/team`: Supabase-mode view backed by `profiles` + owner-only RPC (or hide).
5. Label legacy CMS, outfits, comments, price history and updates as "this browser only" (no fake persistence), unless you approve new tables for outfits/comments (separate migration).
6. Tests: PGlite for the new RPCs (admin vs seller vs customer vs banned admin), mocked-client tests for each UI (loading/empty/error/no fake success), existing suite must stay at 1152 passed / 0 failed. All of it local simulation — **production integration remains NOT VERIFIED** until you run the migration on staging and the smoke checks.
7. Keep the layout warning; narrow its wording to the pages that are still local.

## E. Decisions I need from you
a) Outfits and comments: create real tables now (more scope) or label as local-only for this round?
b) Legacy `/admin/cms/*`: hide from the menu (recommended) or keep with a "local-only" label?
c) Visits/analytics: honest "unavailable" (recommended) or add an analytics table later?
