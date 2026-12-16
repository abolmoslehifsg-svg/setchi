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
