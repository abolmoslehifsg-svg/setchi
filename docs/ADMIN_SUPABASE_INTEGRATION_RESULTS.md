# Admin ↔ Supabase integration — results (v7.4)

Status of production: **NOT VERIFIED.** No test here ran against the real Supabase project or Cloudflare. PGlite and mock-client tests are local simulations, not proof that production works.

## Genuinely connected (verified locally only: PGlite SQL tests + mock-client UI tests)
| Area | Source of truth | Notes |
|---|---|---|
| Admin auth | Supabase Auth + `profiles.role` | unchanged; no localStorage proof |
| Products / categories / bulk price / review | existing tables + RPCs | unchanged |
| Dashboard | `admin_dashboard_stats()` | products, sellers, orders, revenue (paid states), inventory, visits, recent, top |
| Visits | `site_visits` via `record_visit()` | anonymous random id, one row/day/visitor, skips /admin |
| Sellers | `admin_list_sellers`, `admin_set_seller_status` | audited in `admin_audit_log` |
| Orders | `admin_list_orders` (read-only) | no addresses |
| Team | `admin_list_team`, `admin_set_user_role` | super_admin only |
| Outfits | `site_outfits` | empty until admin adds/imports defaults |
| Comments | `style_comments`, `style_comment_votes`, `comment_vote_counts` | moderation at `/admin/comments/` |
| CMS / fonts / contact | `cms_publish_site_settings` (v7.3) | |

## Still local-only (labelled)
Legacy `/admin/cms/*` (hidden from the menu in Supabase mode), `/admin/updates` snapshots, price-change history, local demo accounts (only when Supabase is not configured).
## Not implemented
Payment gateway, settlement/finance, logistics (`/admin/finance`, `/admin/logistics` say so), order status mutation from admin, refunds.

## Manual steps (staging first, backup first)
1. Apply `20261229`, `20261230`, `20261231` in order (down scripts in `supabase/migrations_down`).
2. Run the smoke checks: admin login, dashboard numbers vs SQL counts, approve a test seller, add/delete an outfit, post/delete a comment, visit counter increments, anon cannot select `site_visits`.
3. Only after that treat the integration as production-verified.
