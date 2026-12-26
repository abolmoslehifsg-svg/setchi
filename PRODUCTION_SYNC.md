# SETCHI — Production synchronisation runbook (GitHub ⇄ Supabase ⇄ Cloudflare Pages)

Status of this document: prepared offline. The authoring environment could NOT reach Supabase or Cloudflare (network allowlist), so **nothing here was applied to or verified against production**. Every production step below needs a human with dashboard access.

## 1. What each migration after `20261224` changes (production is believed, not verified, to stop at `20261224`)
| Migration | What it does | Data risk |
|---|---|---|
| `20261225_reconcile_admin_and_storefront_security.sql` | replaces `admin_save_product`; `storefront_stock` → `security_invoker=true`; recreates policy `inventory_public_storefront_read`; column grants `sellers(id,status)`, `inventory(variant_id,quantity,reserved)` to anon/authenticated | none (no rows touched). Risk: if the storefront can no longer read stock, restore with the previous view definition (kept in `20261221`). |
| `20261226_style_advisor_profiles.sql` | new table `style_profiles` (owner-only RLS) + private bucket `style-photos` | additive |
| `20261228_seller_security_hardening.sql` (V7.1) | stricter `products_guard_seller_changes` / `images_guard_seller_changes`; helper `_order_is_paid_state`; seller order policies and RPCs limited to paid-ever states; `admin_review_product` completeness check; explicit grants on RLS helpers | additive, no rows touched. Sellers will no longer see unpaid/cancelled orders. Rollback: `supabase/migrations_down/20261228_seller_security_hardening.down.sql` (re-opens the vulnerabilities; data unchanged). |
| `20261229_cms_foundation.sql` (V7.2) | new tables `cms_pages`, `cms_page_revisions`, `cms_audit_log` + admin-only RPCs + public `cms_get_published`. Additive, no existing table touched. Down script **drops all CMS data**. | none for existing data |
| `20261230_cms_site_settings.sql` (V7.3) | adds `cms_validate_site_settings`, replaces `cms_validate_content` (adds a settings check) and adds admin-only `cms_publish_site_settings`; stores the shared site content in the existing CMS tables. Requires `20261229`. Additive, re-runnable. Down script keeps published data. | none for existing data |
| `20261231_admin_supabase_integration.sql` (V7.4) | adds `admin_audit_log`, `site_visits` + `record_visit`, `admin_dashboard_stats`, `admin_list_sellers`/`admin_set_seller_status`, `admin_list_orders`, `admin_list_team`/`admin_set_user_role`, `site_outfits`, `style_comments`/`style_comment_votes` + `comment_vote_counts`. Requires `20261229`. Additive, re-runnable. **Down script drops the new tables (destroys visits/outfits/comments) — back up first.** | none for existing data |
| `20261232_customer_account_data.sql` (V7.4) | adds `user_outfit_favorites`, `user_saved_looks` (owner-only RLS) and `replace_my_cart(jsonb)` (SECURITY INVOKER, authenticated only). Product favourites reuse `wishlists`, carts reuse `carts`/`cart_items`. Additive, re-runnable. **Down script drops the two tables (destroys saved looks/favourite outfits) — back up first.** | none for existing data |
| `20261233_commerce_admin_wardrobe.sql` (V7.5) | wardrobe constraints + `user_wardrobe_state` + private bucket `wardrobe-photos`; address guard; refund, order-detail/cancel, logistics, finance RPCs. Additive, re-runnable. **Down script drops `user_wardrobe_state` and the new RPCs and the new constraints/triggers (wardrobe combos/prefs would be lost); bucket policies are left in place — back up first; it does not delete stored photos or wardrobe_items.** Requires 20261231 and 20261232. | none for existing data |
| `20261227_seller_system.sql` | `products.review_note`; seller RPCs; guard triggers; `products_seller_update` policy restricted to non-active statuses; seller Storage policies on `product-images` under `sellers/<own seller id>/` | additive; replaces one policy. Down script: `supabase/migrations_down/20261227_seller_system.down.sql` |

`20261223_admin_products.applied-live.sql` is only a marker (the live migration was applied via MCP); the replayable file is `20261223_admin_products.sql`. Do not run the marker.

## 2. Before touching production (explicit approval required)
1. Confirm a restore path exists (Dashboard → Database → Backups / PITR; availability depends on your plan). If none, export first (`pg_dump` of schema + data from a machine you control).
2. Run **`supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql`** (read-only, one SELECT) in the SQL editor and keep the full result. Rows are sorted FAIL → MISSING → UNEXPECTED → WARNING → MANUAL_CHECK → PASS; the first row (`00 summary`) gives counts. MISSING/FAIL/UNEXPECTED are the drift; MANUAL_CHECK needs a human. Do NOT insert rows into migration-history tables to hide drift.
3. Prefer a Supabase **branch / staging project** to rehearse steps 3–4 first.

## 3. Apply
The order is defined **only** in `MIGRATION_GUIDE.md` (§A fresh database, §B existing database). In short for a database whose history stops at `20261224`: `20261225` → … → `20261233`, one file at a time, re-running the drift audit afterwards. Required Supabase Auth redirect URLs, SMTP, Storage and Edge Function steps are in `MIGRATION_GUIDE.md` §C.

## 4. Verify after applying
- Re-run the audit: no FAIL/MISSING/UNEXPECTED; review every WARNING and MANUAL_CHECK; `view storefront_stock` = PASS.
- As anon: storefront loads, product pages show availability. As a customer: `/seller/` shows the "no seller account" state.
- Rehearse (on staging, not production) with two real test accounts: Seller A cannot read/edit Seller B's product, cannot upload to `sellers/<B>/…`; admin approves/rejects in `/admin/review/`.
- Local equivalent already automated: `supabase/tests/production-sequence.test.ts`, `seller-system.test.ts`.

## 5. Cloudflare Pages
- Production branch: `main`. Output directory: `out`. Node 22.
- Build command: **`npm run build:production`** (fails if Supabase is missing/invalid or the bundle is local-only). Full checklist: `docs/CLOUDFLARE_DEPLOYMENT_CHECKLIST.md`.
- Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon/public key only; never `service_role`). **Leave `NEXT_PUBLIC_BASE_PATH` empty** — `/setchi` is only for the GitHub Pages workflow (`.github/workflows/deploy.yml`). A root-domain build was verified locally (`verify-export` OK). No Cloudflare deployment was performed or verified.
- After a deploy, compare the live site with the latest commit by hand (this was not checked).

## 6. Repository housekeeping
Done in the v7.5 release cleanup: the obsolete style-advisor patch/script/stray copies, the logo patch + zip (identical files already in the tree) and `Header.tsx.orig` were removed from the project. **The same files may still exist on GitHub `main`**: delete them there in the release commit (`git rm`), which is what pushing this tree over `main` does when you replace the working tree.

## 7. V7.1 procedure details
**Backup:** PITR or a fresh `pg_dump` is mandatory before step 3; record the timestamp. Migrations 25–28 only add/replace objects, but a restore path must exist.
**Staging:** create a Supabase branch (or separate project) from production schema; run the audit, apply 25→28, run the audit again, then rehearse manually with two seller accounts + a customer + an admin: (a) direct `POST /rest/v1/products` with `status=pending_review` must fail; (b) `external_ref` on insert must fail; (c) seller A uploading to `sellers/<B>/` must fail; (d) an unpaid/cancelled test order must not appear in seller order lists; (e) admin approve/reject (reject needs a reason).
**Production:** only after staging passes and with your explicit approval, apply 28 (and any missing earlier ones) one file at a time in the SQL editor, re-run the audit, repeat the manual checks (a)–(e) with test accounts, then deploy.
**Rollback limits:** `20261228` down script restores the v7 functions/policies only; it does not undo data written meanwhile and re-opens the fixed holes. Earlier migrations have no data rollback; the backup is the only real rollback for data.
**Audit maintenance:** if a migration changes a function/policy/grant, run `node scripts/gen-drift-expectations.mjs` to regenerate the expected blocks in `PRODUCTION_DRIFT_AUDIT.sql` (`--check` runs in tests). Expression hashes assume PG 17; other majors degrade to MANUAL_CHECK.
**Not verified:** nothing in this document was executed against production Supabase or Cloudflare.

## 8. V7.3 additions
**GitHub Actions now requires Supabase:** repository variable `NEXT_PUBLIC_SUPABASE_URL` and repository secret `NEXT_PUBLIC_SUPABASE_ANON_KEY` must exist or the workflow fails before building (no more silent local-only deploys). **Content:** after applying `20261230`, sign in as an admin, open `/admin/content/`, review the form (the default phone number is now empty), press «انتشار برای همه»; verify from another browser. Until the first publish the public site shows the code defaults. Rollback: `migrations_down/20261230_cms_site_settings.down.sql` (published settings rows are kept).


**V7.4 (admin integration):** apply `20261231` on staging after a backup, then run the smoke checks in `docs/ADMIN_SUPABASE_INTEGRATION_RESULTS.md`. Production is NOT VERIFIED until that is done.
