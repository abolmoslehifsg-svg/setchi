# MIGRATION_GUIDE — the single authoritative database sequence (v7.5)

> This is the only place that defines the migration order. `PRODUCTION_SYNC.md` describes *what each migration changes* and the production runbook; it must not list a different order. Older per-phase notes that used to be here were removed because they contradicted the tested sequence.

**Never run anything below against production first.** Use a staging project (or Supabase branch) and a backup (PITR or `pg_dump`). Nothing in this repository was ever executed against a real Supabase project; the sequence below is exactly what the automated SQL suites replay on PGlite (`scripts/lib/migrated-db.mjs`), which is a local simulation, not Supabase.

## A. Fresh database (the tested sequence)
Run each file in the Supabase SQL editor, in this order:
1. `supabase/schema.sql`
2. `supabase/rls.sql`
3. `supabase/commerce.sql`
4. Every file in `supabase/migrations/` **in filename order**, skipping `20261223_admin_products.applied-live.sql` (a marker, not replayable):

| # | File | Purpose (short) |
|---|---|---|
| 1 | `20261212_contract_fixes.sql` | contract fixes |
| 2 | `20261213_seller_registration.sql` | `register_seller` |
| 3 | `20261214_money_bigint_orders.sql` | money as bigint (IRR) |
| 4 | `20261215_schedule_expiry.sql` | order-expiry job (needs `pg_cron`, otherwise only a NOTICE) |
| 5 | `20261216_idempotency_request_hash.sql` | `orders.request_hash` |
| 6 | `20261217_catalog_import.sql` | sample-catalog import functions |
| 7 | `20261218_storefront_read_policies.sql` | storefront read policies |
| 8 | `20261219_inventory_stock_view.sql` | `storefront_stock` view |
| 9 | `20261220_search_products.sql` | `search_storefront_products` |
| 10 | `20261221_integrity_hardening.sql` | integrity/price constraints, definer hardening |
| 11 | `20261222_search_indexes.sql` | search indexes |
| 12 | `20261223_admin_products.sql` | admin product RPCs, bucket `product-images` |
| 13 | `20261224_seed_builtin_categories.sql` | built-in categories |
| 14 | `20261225_reconcile_admin_and_storefront_security.sql` | security reconciliation |
| 15 | `20261226_style_advisor_profiles.sql` | `style_profiles`, bucket `style-photos` |
| 16 | `20261227_seller_system.sql` | seller RPCs/policies |
| 17 | `20261228_seller_security_hardening.sql` | seller security hardening |
| 18 | `20261229_cms_foundation.sql` | CMS tables/RPCs |
| 19 | `20261230_cms_site_settings.sql` | shared site settings publish |
| 20 | `20261231_admin_supabase_integration.sql` | admin dashboard/sellers/orders/team RPCs, visits, outfits, comments |
| 21 | `20261232_customer_account_data.sql` | favourite outfits, saved looks, `replace_my_cart` |
| 22 | `20261233_commerce_admin_wardrobe.sql` | wardrobe (private bucket `wardrobe-photos`), address guard, refunds, order/logistics/finance RPCs |

`schema.sql` already contains `orders.request_hash` and `products.external_ref`, so steps 5–6 only add their functions on a fresh database. Verify: `select name from public.app_migrations order by name;` lists every migration that records itself (`20261224` and `20261225` do not write a row; `20261223` is recorded by the replayable file).

## B. Existing database (upgrade)
There is no single "existing database" order, because production state is unknown to this repository. Procedure:
1. Back up. 2. Run `supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql` (read-only) and keep the output. 3. Apply only the migrations the audit shows as missing, **one file at a time, in the filename order of the table above**; every migration is re-runnable. 4. If the audit reports missing functions defined in `commerce.sql` (e.g. `seller_set_order_status`, `seller_ship_order`) or policies defined in `rls.sql`, re-run those files first (both are re-runnable; `commerce.sql` drops and re-creates `create_order`, whose idempotency key is mandatory) — and only after `20261216` exists on a pre-`20261216` database. 5. Re-run the audit: no FAIL/MISSING/UNEXPECTED. 6. **Do not re-run `20261218`/`20261219` after `20261221`/`20261225`** (they would restore older policies/views). A database whose history stops at `20261224` needs `20261225`→`20261233`.
Production is believed (not verified) to be at `20261224`.

## C. Required Supabase configuration (not verifiable from the repository)
- **Auth → URL Configuration:** Site URL = your public origin; Redirect URLs allow-list must contain `https://<domain>/auth/reset/` and `https://<domain>/account/settings/` (and the `https://<owner>.github.io/setchi/...` equivalents if GitHub Pages is used). Without them password-reset and e-mail-change links fail.
- **Auth → SMTP:** a real sender (the default mailer is rate-limited).
- **Storage:** buckets `product-images` (public read, admin/seller write policies), `style-photos` (private), `wardrobe-photos` (private, `<uid>/<uuid>.<jpg|png|webp>`, 5 MB) are created by the migrations; confirm they exist and that no extra policy touches them (the drift audit flags that).
- **Extensions:** `pgcrypto`; optional `pg_cron` (order expiry), `pg_trgm` (optional search index).
- **First admin:** sign up in the storefront, then in the SQL editor `update public.profiles set role = 'admin' where id = '<uid>';` (use `'super_admin'` for the person who manages the team in `/admin/team/`; see `ADMIN_PRODUCTS.md`).
- **Edge Functions (payment boundary):** see `docs/PAYMENT_INTEGRATION.md`. Deploy `payment-initiate` and `payment-callback --no-verify-jwt` only after a provider adapter exists; without one they answer 503 by design.

## D. Rollback
Down scripts live in `supabase/migrations_down/` (manual). They restore functions/policies but do not undo data written meanwhile; some drop tables (`20261229`, `20261231`, `20261232`, `20261233` — see `PRODUCTION_SYNC.md` for what each destroys). The backup is the only real data rollback.

## E. Behaviour to know
- `create_order`: idempotency key mandatory; same key + different payload → `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` (P0409).
- `confirm_order_paid` refuses expired orders; the gateway layer then records the attempt as `review`. An **approved refund is never paid out or marked `refunded` by the app** (no payout workflow); settlements to sellers have no creation/payout workflow.
- `select * from public.reconcile_ledger();` (service role / SQL editor) lists paid orders without journal and attempts needing review; admins see it in `/admin/finance/`.

## F. Expiry scheduler
Enable `pg_cron`, run `20261215_schedule_expiry.sql`, check `select jobname, schedule from cron.job;` and `select * from public.job_runs order by id desc limit 5;`. Nothing alerts automatically on failures.

## G. Sample catalog (optional, staging/demo only)
Needs an existing approved seller. Generate/verify `supabase/seed/sample_catalog.sql` with `npm run seed:sample` / `npm run seed:sample:check`, replace the all-zero seller uuid, run it in the SQL editor (operator role). Re-runnable; hide with `select public.set_sample_catalog_status('<seller uuid>', 'inactive');`.

## H. Tests against a real PostgreSQL (throwaway server only)
`SETCHI_PG_HOST=<host|socket> SETCHI_PG_PORT=<port> SETCHI_PG_USER=<superuser> npx vitest run supabase/tests/concurrency.pg.test.ts` creates/drops database `setchi_conc`. Without `SETCHI_PG_PORT` those 19 tests are skipped (this is the standing "19 skipped").

## I. Frontend environment
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon/publishable only). When both are set the app runs in database mode; when unset it runs a labelled local demo. Values are inlined at build time — rebuild after changing them. See `.env.example`.
