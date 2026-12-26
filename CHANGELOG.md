# CHANGELOG — v7.5 (final completion: commerce, wardrobe, account)
- **Migration `20261233_commerce_admin_wardrobe.sql` (+down):** wardrobe shape/limit checks, `user_wardrobe_state`, private bucket `wardrobe-photos` with owner-only policies; `addresses_guard`; refund RPCs; admin order detail/cancel, logistics and finance RPCs (all `search_path` pinned, admin-guarded, not executable by anon).
- **Payment boundary:** `supabase/functions/{payment-initiate,payment-callback,_shared}` — provider interface, idempotent settlement, server-side verify, no adapter registered (503). `docs/PAYMENT_INTEGRATION.md`.
- **UI:** real finance and logistics pages, admin order detail + cancel, customer refund request + tracking, saved addresses, wardrobe in Supabase with visible save errors and non-destructive import, forgot/reset password, account settings (password/e-mail).
- **Security/tooling:** drift audit knows `wardrobe-photos`; `npm audit` 0 via `overrides.next.postcss`.
- **Tests:** +commerce-admin (18 SQL), payment-core (12), wardrobe remote, account-security, logistics UI; two outdated tests updated (finance placeholder, address fixtures — the new trigger was not weakened).
- **Release cleanup:** removed `src/modified-files.patch`, `integrate-style-advisor.sh`, `integration-assets/`, `INTEGRATION-STYLE-ADVISOR.md`, `src/INTEGRATION-REFINEMENT.md`, `Header.tsx.orig` and stray duplicate `src/{colors,outfits,sizing}.ts` + duplicate tests (patches were already applied; logo files identical to the tree); added `.env.example`; `MIGRATION_GUIDE.md` is the single migration authority; README/TEST_REPORT/readiness docs rewritten.
- Nothing was verified against real Supabase or Cloudflare.

# CHANGELOG — v7.3 (production integration)
- **CI:** `deploy.yml` hard-requires Supabase (`check-public-env.mjs --require`, literal `REQUIRE_SUPABASE: "true"`) before the build and verifies the export afterwards (`scripts/check-build-supabase.mjs`, new); `package.json` `build:production` chains the same guards (for Cloudflare). Values are never printed.
- **Shared CMS:** migration `20261230_cms_site_settings.sql` (+down) — server-side validation + admin-only atomic publish of site settings into the existing `cms_pages`/`cms_page_revisions` (page `site-settings`). `src/lib/shared-site-content.ts` (new), `site-content.ts` now backed by the shared source (localStorage only in local-only dev mode / unsubmitted draft). `/admin/content` and `/admin/fonts` publish via the RPC with real success/failure reporting.
- **Contact:** default `contactPhone` is now empty (published only when an admin configures it); all contact surfaces read the shared source.
- **Tests:** +74 (cms-site-settings 31, shared-site-content 12, site-content.shared 7, contact-shared 3, admin content shared 5, ci-production 15); contact tests configure a phone explicitly; `cms-foundation` anon-function list gained `cms_validate_site_settings`.
- **Docs:** `docs/V7.3_PRODUCTION_INTEGRATION_AUDIT.md`, `docs/CLOUDFLARE_DEPLOYMENT_CHECKLIST.md`, `PRODUCTION_SYNC.md`, `CMS_ARCHITECTURE.md` updated.
- Nothing was verified against production Supabase/Cloudflare.

# CHANGELOG — v7.2 refinement (controlled patch)
- **Contact centralised:** new `src/lib/contact-settings.ts` + `use-contact-settings.ts`; `contactEmail`/`contactPhone` added to site-content (Telegram fields reused); `ContactMethods`, `/support`, `/collaborate` read the same validated settings; two fields added to `/admin/content`. Defaults keep the previously public values. Limitation: site-content is browser-local (see `docs/V7.2_REFINEMENT_AUDIT.md`).
- **Tokens:** `--cta-ink` added; hardcoded `#B96A45`/`#D58A5B` removed from `ContactMethods` and `Footer` (Footer hover uses existing `--cta-hover`).
- **Naming:** «ارتباط با ما» used consistently (contact, footer, support, collaborate). Footer `/contact` de-duplication documented and tested.
- **Tests:** +`ContactMethods.test.tsx`, `contact-settings.test.ts`, `Footer.contact.test.tsx`, `contact-pages.test.tsx`.
- **Docs:** `docs/V7.2_REFINEMENT_AUDIT.md` (CMS source of truth, catalog-diagnostic review, security review, production checklist).

# CHANGELOG — V7.2 (catalog audit fixes + CMS foundation)
- **Catalog:** `CATALOG_AUDIT.md`, read-only `supabase/reconcile/CATALOG_DIAGNOSTIC.sql`; database mode no longer resolves bundled sample ids (`src/lib/demo-products.ts`) so home carousel/outfit page/favorites stop producing `/products/view/?id=p1` links; `SafeImage` branded fallback + URL validation + pre-hydration failure detection; `/seller` now forwards to the dashboard (`src/app/seller/page.tsx`); `supabase/client.ts` delegates to server-safe `supabase/configured.ts`.
- **CMS foundation:** migration `20261229_cms_foundation.sql` (+down), `src/lib/page-builder/*`, `src/components/page-builder/*`, public route `/p/`, `CMS_ARCHITECTURE.md` (Phases 3–7 not implemented).
- Tests: +catalog diagnostic, demo-products, SafeImage, /seller, carousel DB-mode, page-builder validation/ops/client/renderer, CMS SQL suite; drift-audit expectations regenerated.

# CHANGELOG — V7.1 (seller security hardening)
- Migration `20261228_seller_security_hardening.sql` (+ down script): direct-write bypass of seller product validation closed, `external_ref` INSERT protection, image row validation, paid-only seller order visibility (RPCs + RLS), admin approval completeness, explicit EXECUTE grants on RLS helpers.
- `supabase/reconcile/production_drift_audit.sql` replaced by `PRODUCTION_DRIFT_AUDIT.sql` (17 check categories, 6 statuses, generated expectations via `scripts/gen-drift-expectations.mjs`).
- Tests: +88 (regression 48, drift audit 40) and RPC parameter contract + rollback test in `production-sequence.test.ts`. No `src/` application code changed.
- Docs: `SECURITY_AUDIT.md`, `TEST_REPORT.md`, `CLEANUP_REPORT.md`, `PRODUCTION_SYNC.md` updated. Nothing deleted.

# CHANGELOG — Phase 12 (Supabase-backed admin product management)

- **Removed** `src/lib/admin-catalog.ts` and every localStorage product path: admin products, price/stock edits, category discounts and CSV import now go to PostgreSQL. Without Supabase the admin pages show a clear notice and write nothing. Demo storefront (`getAllProducts`) no longer reads the old `setchi_catalog_v1` key; it was removed from backup `DATA_KEYS` (old backups' key is reported as ignored). The local price-history/"sell 1"/reset features were removed (they could not be fed by a database).
- **Migration `20261223_admin_products.sql`:** `_admin_guard()` (role from `profiles`), RPCs `admin_save_product` (one transaction: product, variants, inventory, images; full validation; idempotent by product id), `admin_set_product_status`, `admin_delete_product` (archive when ordered), `admin_bulk_price` (results are whole toman), `admin_list_orphan_images`; `product_images.storage_path`; bucket `product-images` + admin-only Storage policies; EXECUTE only for `authenticated` (anon none; guard function none).
- **New code:** `src/lib/admin-products-model.ts` (pure model/validation/errors), `src/lib/admin-csv.ts` (pure CSV parser), `src/lib/marketplace/admin-products-client.ts` (data layer: RPC, upload + cleanup strategy, in-flight guard), rewritten `src/app/admin/products/page.tsx`, `pricing/page.tsx`, dashboard counts from the database.
- **Tests:** `supabase/tests/admin-products.test.ts` (24), `admin-roundtrip.test.ts` (6), `src/lib/marketplace/admin-products-client.test.ts` (18), `src/app/admin/products/page.test.tsx` (7), `src/lib/csv-import.test.ts` rewritten for the pure parser (old merge assertions moved to client/round-trip tests), `use-live-catalog.test.tsx` demo-mode test inverted on purpose (leftover local catalog is now ignored), `storefront.test.ts` applies migration 23 and extends the EXECUTE allow-list.
- Docs: `ADMIN_PRODUCTS.md`.

# CHANGELOG — Phase 11 (integrity, recovery and quality overhaul)

## v7.4 — Admin panel Supabase integration
- Migration `20261231_admin_supabase_integration` (audit log, site_visits, dashboard/sellers/orders/team RPCs, site_outfits, style_comments + votes).
- Dashboard, sellers, orders, team, outfits, comments now read/write Supabase in Supabase mode; honest loading/error/empty states; no fake success.
- Legacy `/admin/cms/*` hidden in Supabase mode; finance/logistics placeholders state they are not implemented.
- Migration `20261232_customer_account_data`: favourites, saved looks, account cart (`replace_my_cart`), order history page.
- Production NOT VERIFIED — see docs/ADMIN_SUPABASE_INTEGRATION_RESULTS.md.

## Database (new migrations: `20261221_integrity_hardening.sql`, `20261222_search_indexes.sql`; `rls.sql`/`commerce.sql`/`schema.sql` updated)
- Inventory: seller `DELETE` removed (policies split into insert/update; no delete policy); trigger now covers INSERT/UPDATE/DELETE: refuses deleting rows with reservations (also for the operator), direct API deletes, changing `variant_id`, touching `reserved`, `quantity < reserved`.
- Public read policies (products/images/variants) require the seller to be **approved** (`seller_is_listed`) — suspended/rejected sellers vanish from direct API reads, the stock view and search; owner/admin still see their rows.
- Zero-price rule: **rejected** — `product_variants.price between 1 and …` and `order_items.unit_price > 0` (`NOT VALID`, so legacy rows don't block the migration), `create_order` refuses zero-priced variants, search ignores them.
- All SECURITY DEFINER functions pinned to `search_path = public, pg_temp`; explicit REVOKE/GRANT allow-lists (`claim_seller_role`, `register_seller` only for authenticated; trigger functions not callable). `app_migrations` is RLS-protected and not readable by API roles.
- Search: offset hard-capped at 1000 server-side; indexes for the access patterns (+ optional guarded `pg_trgm` index).

## Frontend
- Checkout: cart and idempotency key are cleared only after the order was read back from the server; a recovery record (`setchi_last_order_v1`) is stored first; failed status read keeps everything and shows the code with a retry button; refresh restores the confirmation; order lookup by code/id in the empty cart.
- Catalog mapper drops zero-priced variants (same rule as the DB).
- Wardrobe IndexedDB: writes resolve on transaction `complete`; abort/error handled; localStorage backup removed only after commit.
- Backup/restore: format+version validation before any change, merge vs full restore, rollback on partial failure, safety snapshot, accurate messages; admin UI shows failures as errors.
- Comments: every operation returns the true persistence result; UI shows failures; input cleaned; malformed stored records ignored. Notice that comments are browser-local.
- Customer (local demo) password: one exact-as-typed policy; legacy trimmed hashes still work.
- Wardrobe engine: order-independent scoring, shoes/outer layers that clash are left out (explicit thresholds), deterministic ordering, safe on missing data.
- Search page: duplicate request (Enter + debounce) removed, generation control drops stale answers, load-more uses the displayed filters, failed load-more keeps results, offset capped; demo filters follow the same variant-level semantics as SQL.
- About image: local fallback illustration (`src/assets/about-store.svg`), default content no longer depends on an external host.
- Admin (Supabase mode): session re-validated on focus/visibility/every 5 min, fails closed.
- Honest UI notes on favorites, wardrobe, style assistant, try-on.

## Breaking changes / migration requirements
- Upgrade databases: re-run `rls.sql` and `commerce.sql` (they carry `create_order` with the price rule), then the migrations in order; `20261221` and `20261222` last. See MIGRATION_GUIDE.
- Sellers can no longer delete inventory rows (delete the variant instead; refused when it was ever ordered).
- Zero-priced variants become non-sellable.
- Local demo accounts: no change needed.

# CHANGELOG — Phase 10 (admin login, password toggle, hero, search, fonts)

## Fixed / added
1. **Admin login.** Local demo: there is no default owner password, so the login refuses everything until one is stored **in the same browser origin** (the console snippet is per-origin: setting it on the old domain does nothing on the new one). Also fixed inconsistencies: passwords were trimmed when set but not when verified; tampered hash records (huge iteration counts) could hang the tab; stored non-string/malformed records are now rejected safely. Login errors are generic (`invalid`), plus `network` / `empty` / `unavailable`. **Supabase mode (new):** the admin signs in with Supabase Auth and is admitted only if `profiles.role` is `admin`/`super_admin`; browser storage is never consulted and a customer/seller account is signed out again. The admin *pages* still hold their data in the browser (demo) — see BUG_REVIEW.
2. **Password toggle:** `PasswordField` (inline SVG eye, `aria-label`/`aria-pressed`, keyboard, LTR, value preserved) used on admin login, admin team, customer login and register.
3. **Hero:** root cause = default image was an external Unsplash hot-link; when it failed (blocked/offline) or the stored value was empty, the hero showed a grey placeholder / nothing. Now a bundled local illustration (`src/assets/hero-outfit.svg`) is the default and the fallback for empty/invalid/failed images (`src/lib/hero-image.ts`).
4. **Search:** `/search/` page + header icon. Database mode: RPC `search_storefront_products` (migration 20261220; visibility enforced inside; returns only ids+total) → id-filtered catalog fetch + stock view. Demo mode: the local catalog. Debounce 350 ms, stale-answer guard, pagination (12/page, max 48), filters (category, size, colour, price), loading/empty/error states, Persian/Arabic letter and digit normalisation, LIKE-wildcard and injection safe.
5. **Fonts:** root cause = the CSS hardcoded `/setchi/fonts/…` while no font files existed in the repo (`public/fonts` was missing) — a 404 on any host. Vazirmatn (400/500/600/700, Arabic+Latin) and Fraunces are now bundled (SIL OFL) and referenced with relative URLs, so Next rewrites them with the configured basePath. Default `NEXT_PUBLIC_BASE_PATH` is now empty (root domain); the GitHub Pages workflow passes `/setchi` explicitly.
6. `scripts/verify-export.mjs` now checks every emitted font URL (200, under the base path, Regular and Bold present) and works with an empty base path.

# CHANGELOG — Phase 9 (security hardening; real-Supabase validation NOT possible in this session)

## Added
- `supabase/migrations/20261219_inventory_stock_view.sql` (mirrored at the end of `rls.sql`): view `storefront_stock(variant_id, product_id, available)` — only `greatest(0, quantity - reserved)` of purchasable variants (active variant + active product + approved seller). `inventory` is readable only by the owning seller and admins; anon has no privileges on it. `create_order`/reservation logic unchanged.
- Catalog client: the `inventory` embed was removed; stock is a second parallel request to `storefront_stock` merged in `mapCatalogRows` (missing stock row ⇒ 0, fail closed; either request failing fails the load). `sellers!inner` is un-aliased so the status filter path is `sellers.status`.
- Tests: 8 SQL security tests (view shape, no counters via table/view, no writes, seller own-only, admin all, hidden variants, `create_order` independent of client data / forged fields / over-stock), catalog-client/hook/cart tests adapted and extended (never queries `inventory`).
- Docs: Supabase staging runbook (SETUP-FA §Phase 9), admin-panel architecture comparison (BUG_REVIEW), reconciled readiness/issues/evaluation.

## Not done (stated plainly)
- No test ran on a real Supabase project (no access; `supabase.com` blocked, no CLI, no Docker daemon). Phase 9 status: **implemented but unverified**.
- A local PostgREST run was attempted and blocked by the environment's safety check; not retried.

# CHANGELOG — Phase 8 (real customer path: Supabase Auth → database catalog → variant cart → pending order)

## Added
- **Customer auth on Supabase** (`src/lib/marketplace/auth.ts`, new `src/lib/customer-auth.ts`): `signUp` / `signIn` / `signOut` / `getSessionUser` extended with typed failures (`invalid_credentials`, `email_not_confirmed`, `already_registered`, `weak_password`, `rate_limited`, `network`), the obfuscated "already registered" response (user with empty `identities`), `emailRedirectTo` under the basePath, `onAuthChange` (`onAuthStateChange`), and a logout that clears the session even offline (`signOut({scope:"local"})`). `useCustomerSession()` replaces the localStorage reads in `Header`, `HomeHero` and `OutfitComments`; the display name comes from `profiles`. Sign-up sends only `display_name`; the `handle_new_user` trigger always creates the role `customer`.
- Login/register pages: e-mail field + clear errors + "confirm your e-mail" state in Supabase mode; username flow unchanged in demo mode; `?next=` redirect (same-site paths only, `safe-next.ts`); notice that old local demo accounts are not Supabase accounts (not migrated, not auto-logged-in; guest cart kept).
- **Database catalog** (`src/lib/marketplace/catalog-client.ts`, `use-live-catalog.ts`): one embedded query (products + category + brand + approved seller + images + variants + inventory), mapped to the existing `LiveProduct` model with `variants[]` (`id`, `size`, `color`, price in toman converted once from IRR, `available = quantity - reserved`). Loading / error (with retry) / empty states on the products page and product detail. Supabase configured → database only (localStorage and sample data are not read); not configured → the previous demo mode.
- **Variant in the cart**: `OrderPanel` passes the real `product_variants.id`, the variant's price and the variant's sellable stock; `ProductDetail` disables sold-out/nonexistent size-colour combinations and shows the variant price; `CartContext.updateVariant` takes an optional resolved variant (otherwise the stale `variantId` is dropped); a non-string `variantId` in storage drops the line.
- **Cart page**: lines are resolved against the live database catalog (uuid, price, stock); old local-id lines are explained and block online ordering; the order button appears only for a fully orderable cart and a logged-in customer (login/register links with `?next=/cart/`); the name is pre-filled from the profile; honest "payment not made" notice on the success view.
- **Sample catalog import** (additive): `supabase/migrations/20261217_catalog_import.sql` (`products.external_ref`, `import_sample_catalog`, `set_sample_catalog_status`; operator-only, requires an existing approved seller, idempotent, never resets stock), `src/lib/marketplace/catalog-import.ts`, `scripts/gen-sample-catalog.mjs`, `supabase/seed/sample_catalog.{json,sql}`, `npm run seed:sample[:check]`.
- **RLS corrective migration** `supabase/migrations/20261218_storefront_read_policies.sql` (mirrored in `rls.sql`): customers only read ACTIVE variants (and their inventory) of active products.

## Fixed (found by the new tests)
- After a successful online order the success screen never appeared: `clearCart()` made the empty-cart early return win over the `online` view.
- Double-click guard used React state only: three rapid clicks sent three requests (same idempotency key, so no duplicate order, but wasted calls). Now a synchronous `useRef` guard.
- Customers could read deactivated variants (and their stock) of active products (RLS).
- `updateVariant` kept the old `variantId` after a size/colour change.
- The cart trusted the stored `variantId`/price; it now orders with the variant resolved from the live catalog and displays the live price.
- The online-order button was shown for zero-stock/over-quantity lines and only refused at click; it is now hidden until the lines are fixable-and-fixed.

## Not changed on purpose
`create_order`, idempotency, payment settlement, expiry, ledger, admin panel, Seller Center, payment gateway, Next.js version (still 15).


# CHANGELOG — round 5

## Fixed (confirmed bugs)
- **4.1 Legacy pending order** (`src/lib/order.ts`, `src/app/cart/page.tsx`): a pending record without `lines` was restored with `lines: []`, `total: 0` and confirmed as an empty order. `confirmedRecord` now keeps a valid modern snapshot untouched, and for legacy/corrupted snapshots falls back to the current cart converted with `toOrderLines`, recomputing the total from those lines. The record always has a `lines` array and `total` always equals the stored lines.
- **4.2 Mobile validation in `create_order`** (`supabase/commerce.sql`): new `public.normalize_iran_mobile()`; `create_order` rejects invalid numbers (`22023 invalid mobile number`) and stores the normalised `09xxxxxxxxx`. Same contract as `src/lib/phone.ts`. The repeated-digit / sequence heuristics were REMOVED from both sides: they rejected structurally valid numbers (e.g. 09123456789, 09120000000).
- **4.3 Stock-aware cart** (`src/context/CartContext.tsx`, `src/lib/cart-rules.ts`): `CartItem.stock` (snapshot, optional). `addItem`, `updateQuantity`, `updateVariant` merges and hydration all clamp with `min(10, stock)`. Untracked (`undefined/null`) = global cap only; 0 / negative / NaN / non-number stock = line cannot exist (not added, not restored). `maxQuantityFor(NaN)` now returns 0 (was 10). `OrderPanel` and `try-on` pass the product stock.
- **5.1 Expiry scheduling**: `supabase/migrations/20261215_schedule_expiry.sql` schedules `run_expire_pending_orders()` every minute with pg_cron (only if the extension exists; otherwise prints a NOTICE and schedules nothing). `run_expire_pending_orders()` is not callable by API roles, logs every run in `job_runs` (admin-readable), never raises (failure = row with `ok=false`; next tick retries).
- **11 CMS links**: `sanitizeHtml` rewrites root-relative `<a href="/x">` to include the basePath (`withBasePath`); external, `//host`, `#`, `?`, `mailto:`, `tel:`, relative and already-prefixed links are untouched. Sanitisation unchanged.
- **10 Money**: `formatPrice` accepts `number | bigint`; new `parseIrr` (exact; rejects fractions/unsafe/negative/garbage) and `formatIrrAsToman` (converts once, shows a sub-toman remainder instead of rounding).

## Added
- `public.payment_attempts`, `record_payment_attempt()`, `settle_payment_attempt()` (server-only; amount always from the order; unique `(gateway, gateway_ref)`).
- `src/modules/payments/gateway.ts`: provider-neutral `settlePayment` + `loadGatewayConfig` (reports **unconfigured** without server env vars). No provider is implemented.
- Immutable double-entry ledger: `ledger_entries` (no UPDATE/DELETE/TRUNCATE even for the service role), `post_journal()` (balanced + idempotent), payment journal posted inside `confirm_order_paid`, `reconcile_ledger()`.
- `src/lib/marketplace/orders-client.ts` + cart-page "online order" button (`create_order` with idempotency key, double-submit guard, server totals, real status read). Shown only when Supabase is configured AND every cart line has a `variantId`.
- Admin layout: visible notice that admin auth is a browser-only demo.

## Not changed on purpose
PBKDF2 (see BUG_REVIEW), dependency versions, `next` (audit fix needs next@16).


# CHANGELOG — round 6 (idempotency + payment settlement)

## Fixed
- **create_order idempotency race** (`supabase/commerce.sql`): CONFIRMED on real PostgreSQL 16 (6 parallel requests with one user+key -> losers failed with `orders_user_idempotency_key` unique violation; also a retry arriving while the first request was still running). Fix: `pg_advisory_xact_lock(hashtextextended('create_order:<user>:<key>', 0))` before the lookup. Scope = (user, key); other users/keys never wait; released at commit/rollback (crash/timeout safe); hash collisions only cause brief extra waiting, never wrong results (lookup is by exact user+key, unique index kept); first lock taken, so no deadlock cycle with inventory/order locks. Behaviour verified under READ COMMITTED.
- **settlePayment trusted the browser** (`src/modules/payments/gateway.ts`): CONFIRMED — `nok`/`cancelled` finalised the attempt without asking the provider. Now the request carries NO verdict (`callbackStatus` removed); every unsettled attempt is decided by `gateway.verify` (server-to-server). Failure/cancel is final only when the gateway declares `authoritativeFailure` and the provider reports it; otherwise the attempt stays `initiated` (pending, retryable). Provider timeout -> pending. Amount always from our `payment_attempts` row.
- **Expired order could still be paid before the sweeper ran** (`confirm_order_paid`): CONFIRMED (status check only). Now time-based: `expires_at < now()` -> `order expired`. The gateway layer records such a provider-confirmed payment as attempt status `review` (money received, needs refund/manual resolution) instead of losing it; same for an amount mismatch (was wrongly `failed`).
- `reconcile_ledger()` now also reports `payment_needs_review` and `verified_attempt_order_not_paid`.
- `payment_attempts.status` gained `review` (constraint upgraded in place).

## Added
- `supabase/tests/concurrency.pg.test.ts`: real multi-connection tests (one `psql` process per request) against a throwaway PostgreSQL; skipped unless `SETCHI_PG_PORT` is set.

# CHANGELOG — round 7 (idempotency hardening, scoped)
- `create_order`: the idempotency key is now MANDATORY (NULL / empty / whitespace-only incl. tabs and newlines -> `IDEMPOTENCY_KEY_REQUIRED`, errcode 22023). The advisory transaction lock now runs for every valid request. Signature lost `default null` on `p_note`/`p_idempotency_key` (callers must pass all four; the app already does).
- Same key + different effective payload -> `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` (errcode P0409); same payload -> same order. Fingerprint = sha256 over canonical JSON of validated/normalised address, note and aggregated lines (sorted by variant); prices, timestamps and trace data are excluded; only the hash is stored in `orders.request_hash`. Computed and compared after the lock. Orders created before the column existed (hash NULL) keep the old replay behaviour.
- New migration `supabase/migrations/20261216_idempotency_request_hash.sql` (adds the column; apply it, then re-run `commerce.sql`, which drops/re-creates `create_order`). `schema.sql` has the column for fresh installs. The unique index is untouched. Earlier migrations unchanged.
- Note: `src/lib/marketplace/orders-client.ts` was not changed; it would map the new payload-conflict error to a generic retryable failure, but it never reuses a key for a changed cart (`attemptKey` is keyed by the cart signature).

# CHANGELOG — round 7b (audit follow-up)
- `MIGRATION_GUIDE.md` rewritten with the complete order incl. `20261216` before `commerce.sql` (was a P0 omission); `BUG_REVIEW.md` round 7/7b; `12_DOMAIN_EVALUATION.md` brought up to date.
- `orders-client.ts`: `P0409` / `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` → non-retryable `conflict`; `IDEMPOTENCY_KEY_REQUIRED` → validation.
- `package.json` `engines.node >=22.22.2` (lockfile's strictest requirement: jsdom ^22.22.2) and `.nvmrc`.

## Seller system (2026-12-20)
- Migration `20261227_seller_system.sql`: seller RPCs, review workflow with rejection note, guard triggers, seller storage policies.
- Seller Center pages (dashboard, products, product form, orders, settings, register, login) and `/admin/review/`.
- See `SELLER_SYSTEM.md`.

## Production sync prep (2026-12-20)
- `supabase/reconcile/production_drift_audit.sql` (read-only drift audit), `supabase/tests/production-sequence.test.ts`, `PRODUCTION_SYNC.md`; logout confirmation dialog.
