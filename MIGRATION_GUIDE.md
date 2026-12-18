# MIGRATION_GUIDE — Phase 12 additions (read first)
- New: `supabase/migrations/20261223_admin_products.sql` (admin product RPCs, `product_images.storage_path`, bucket `product-images` + admin-only Storage write policies). Rollback: `supabase/migrations_down/20261223_admin_products.down.sql` (manual).
- **Order:** `schema.sql` → `rls.sql` → `commerce.sql` → `20261215` … `20261222` → `20261223`. Existing database: run only `20261223` (re-runnable). `app_migrations` must list `20261223_admin_products`.
- After deploying, promote an admin and follow `ADMIN_PRODUCTS.md` (Storage, Cloudflare env vars, manual test procedure on a real Supabase project).

# MIGRATION_GUIDE — Phase 11 additions (read first)

**Upgrade database:** re-run `supabase/rls.sql` and `supabase/commerce.sql` FIRST (they hold the new policies, the inventory trigger, the zero-price constraints and `create_order` with `v.price > 0` — the migration `20261221` does not redefine `create_order`), then run migrations in order, ending with:
- `supabase/migrations/20261221_integrity_hardening.sql` (seller_is_listed, read policies, inventory policies/trigger, price constraints `NOT VALID`, definer search_path, revokes, `app_migrations` locked down). **Run it after 20261218–20261220; never re-run 20261218/19 after it** (they would restore the older policies).
- `supabase/migrations/20261222_search_indexes.sql` (indexes; optional pg_trgm index inside a guarded block).
**New database:** `schema.sql` → `rls.sql` → `commerce.sql` → `20261215`, `20261217`, `20261218`, `20261219`, `20261220`, `20261221`, `20261222`.
`app_migrations` should then also list `20261221_integrity_hardening` and `20261222_search_indexes`.
Legacy zero-priced variants: find them with `select id from public.product_variants where price <= 0;` — they stay in the table (constraint is `NOT VALID`) but cannot be bought or found; fix the prices, then `alter table public.product_variants validate constraint product_variants_price_positive;`.


# MIGRATION_GUIDE (current as of Phase 8)
Never run these against production first. Use a staging project and a backup. Requires Node >= 22.22.2 for the app tooling (`engines`, `.nvmrc`).

## Existing database (upgrade) — apply IN THIS ORDER
1. `supabase/migrations/20261212_contract_fixes.sql`
2. `supabase/migrations/20261213_seller_registration.sql`
3. `supabase/migrations/20261214_money_bigint_orders.sql`
4. `supabase/migrations/20261216_idempotency_request_hash.sql`  ← adds `orders.request_hash`. **Must be applied BEFORE step 6**: the new `create_order` writes/reads that column.
5. `supabase/rls.sql`
6. `supabase/commerce.sql` (re-runnable). It DROPS and re-creates `create_order` (the key is now mandatory, so the old `default null` parameters are removed; callers must pass `p_address, p_items, p_note, p_idempotency_key`).
7. `supabase/migrations/20261215_schedule_expiry.sql` (needs `commerce.sql` first; schedules expiry only if `pg_cron` exists, otherwise prints a NOTICE and schedules nothing).
8. `supabase/migrations/20261217_catalog_import.sql` (Phase 8; adds `products.external_ref`, `import_sample_catalog`, `set_sample_catalog_status`; needs `commerce.sql` for `is_api_caller`).
9. `supabase/migrations/20261218_storefront_read_policies.sql` (Phase 8; customers only read ACTIVE variants/inventory of active products; needs `rls.sql` helper functions).
10. `supabase/migrations/20261219_inventory_stock_view.sql` (Phase 9; creates the view `storefront_stock` (variant_id, product_id, available) and restricts `inventory` to the owning seller/admin; anon loses all table privileges; needs `rls.sql` helpers). **Run it before deploying the Phase 9 front end** — the new catalog client reads stock from the view, not from `inventory`.
11. `supabase/migrations/20261220_search_products.sql` (Phase 10; `fa_norm()` + RPC `search_storefront_products`, granted to anon/authenticated; already mirrored at the end of `rls.sql`). Needed by `/search/` in database mode.
All files are re-runnable. Every migration records itself in `app_migrations`: `select name from public.app_migrations order by name;` should list 20261212, 20261213, 20261214, 20261215 (if cron available/attempted), 20261216, 20261217, 20261218, 20261219, 20261220.

## New database
`supabase/schema.sql` → `supabase/rls.sql` → `supabase/commerce.sql` → `supabase/migrations/20261215_schedule_expiry.sql` → `20261217_catalog_import.sql` → `20261218_storefront_read_policies.sql` → `20261219_inventory_stock_view.sql` → `20261220_search_products.sql`. (`schema.sql` already contains `orders.request_hash` and `products.external_ref`, and `rls.sql` already contains the storefront read policies and the `storefront_stock` view; 20261216 is not needed, and 20261217/18 only add the import functions / re-apply the policies.)

## Behaviour changes to know about
- `create_order`: key mandatory (NULL/blank → `IDEMPOTENCY_KEY_REQUIRED`); same key + different effective payload → `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` (SQLSTATE P0409); orders created before the migration have no hash and keep the old replay behaviour.
- `confirm_order_paid` refuses orders past `expires_at` (`order expired`) even before the sweeper ran; the gateway layer records such a payment as attempt status `review` (money received, needs manual refund — there is no refund workflow yet).
- Orders paid before the ledger existed have no journal: `select * from public.reconcile_ledger();` lists them (service role / SQL editor only), plus any `payment_needs_review` rows.

## Enable the expiry scheduler (Supabase Cron)
1. Dashboard → Database → Extensions → enable `pg_cron`.
2. Run `20261215_schedule_expiry.sql`. Check: `select jobname, schedule from cron.job;` shows `setchi-expire-pending-orders`.
3. Verify: `select * from public.job_runs order by id desc limit 5;` (`ok = true`). Monitor `ok = false` rows and alert on repeated failures — nothing alerts automatically.

## Payments (NOT configured)
Server env (never `NEXT_PUBLIC_*`): `PAYMENT_GATEWAY`, `PAYMENT_MERCHANT_ID`, `PAYMENT_CALLBACK_SECRET`. Still to build: initiation endpoint (calls `record_payment_attempt`), HTTPS callback Edge Function wrapping `settlePayment` (the request is only a trigger), a `PaymentStore` over the service-role client (key only in the function's secrets), callback authentication/rate limiting, and a gateway adapter whose `authoritativeFailure` is set only after reading the provider's inquiry API.

## Sample catalog import (Phase 8) — prerequisites and procedure
The import NEVER creates users, owners or sellers. You need an **existing, approved seller** owned by a real account:
1. Sign up a real user in the storefront, register a shop (`/seller/register` → `register_seller`), then approve it as an operator: `update public.sellers set status = 'approved' where slug = '<slug>';` (SQL editor).
2. `select id from public.sellers where slug = '<slug>';`
3. Open `supabase/seed/sample_catalog.sql` (generated from `src/data/products.ts` with `npm run seed:sample`; `npm run seed:sample:check` fails if it is stale), replace the all-zero seller uuid with that id, choose `'draft'` (hidden) or `'active'` (visible; staging/demo only), and run it in the **SQL editor** (operator role). The function is not executable by `anon`/`authenticated`.
4. Re-running is safe: products are matched on `(seller_id, external_ref='sample:<id>')`, variants on the deterministic `SMP-…` SKU, inventory rows are only inserted when missing (stock/reservations are never reset). Prices are stored in IRR (toman × 10).
5. Separation: sample rows carry `external_ref like 'sample:%'` and the tag `sample`. Hide them when real products go live: `select public.set_sample_catalog_status('<seller uuid>', 'inactive');`.
Verify: `select count(*) from public.product_variants where sku like 'SMP-%';` and `select p.title, v.size, v.color, v.price, i.quantity from public.products p join public.product_variants v on v.product_id=p.id join public.inventory i on i.variant_id=v.id where p.external_ref like 'sample:%' limit 10;`

## Frontend env
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon only; **when both are set the storefront runs in database mode: Supabase Auth + database catalog, nothing local is mixed in; when unset it runs the local demo**). These are inlined at build time — rebuild after changing them. Never put the `service_role` key in any `NEXT_PUBLIC_*` variable or in `src/`, optional `NEXT_PUBLIC_BASE_PATH` (default `/setchi`; empty string for root hosting; also used for CMS links).

## Tests against a real PostgreSQL
Only on a THROWAWAY server: `SETCHI_PG_HOST=<socket|host> SETCHI_PG_PORT=<port> SETCHI_PG_USER=<superuser> npx vitest run supabase/tests/concurrency.pg.test.ts` (creates/drops database `setchi_conc`, creates roles anon/authenticated if missing). Without `SETCHI_PG_PORT` those 19 tests are skipped.

## Phase 9 — 20261219 notes
- Additive: `create or replace view`, policy replace, revoke/grant. `create_order` and the reservation functions are untouched (SECURITY DEFINER, they never depended on customer read access to `inventory`).
- Re-runnable (tested twice on PGlite). Rolling back: re-create the old `inventory_read` policy from `20261218` and drop the view; the old front end then works again.
- Supabase's database linter may warn about a "security definer view" for `storefront_stock`. This is intentional: the view runs as its owner so customers can read ONLY `available` of purchasable variants; the counters themselves stay unreadable.
- Legacy-data/pg_cron/fresh-vs-existing staging runs: NOT executed (no Supabase access in this session); only PGlite replay and a throwaway PostgreSQL 16 were used. See `SETUP-FA.md` §Phase 9 for the exact staging runbook.
