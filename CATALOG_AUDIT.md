# SETCHI — Catalog audit, data readiness and storefront fixes (V7.2)

**Production verification: NOT VERIFIED.** `ymbkdwayywntbelgshcn.supabase.co` and `setchi.pages.dev` are blocked from the authoring sandbox (agent proxy, 403). No production counts could be read. Everything below about production is derived from the repository and a local PGlite simulation. Run `supabase/reconcile/CATALOG_DIAGNOSTIC.sql` (read-only) in the Supabase SQL editor to get the real numbers.

## 1. Why the catalog is empty (what can and cannot be proven)
The storefront query (`src/lib/marketplace/catalog-client.ts`) is `products` with `status=active`, `sellers!inner(status=approved)` and `product_variants.is_active=true`, plus the RLS rule `seller_is_listed`. Each filter is intentional (and must not be weakened). A product appears only if **all** hold: active product + existing approved seller + ≥1 active variant (price>0). The query shape was verified against a local database (`supabase/tests/storefront.test.ts`, existing) and the new `catalog-diagnostic.test.ts`.
An empty result with a working connection therefore means no row satisfies all conditions. The most likely cause is **no catalog data / no approved seller in production** (the repo has no automatic seed; `import_sample_catalog` needs an approved seller and is operator-only). This is a hypothesis: the diagnostic script reports which condition fails (rows 11, 21, 23, 31, 32, 41). Alternatives it distinguishes: sellers pending/rejected, products draft/pending_review, inactive variants, products without variants, unapplied migrations (rows 60–62).
Not a cause (verified in code): PostgREST relationship syntax (`sellers!inner` with un-aliased embed so `sellers.status` filters apply), stock requirement (stock affects "ناموجود", not visibility).

## 2. Production counts
NOT VERIFIED (no access). Use `CATALOG_DIAGNOSTIC.sql`; it prints sellers total/approved/by status, products by status, variants total/active, products linked to approved sellers, products eligible for display, eligible with images, eligible with sellable stock, variants without inventory, `storefront_stock` view presence/security_invoker, migration count. Counts only; no customer data.

## 3. Publication requirements (as implemented)
`products.status='active'` · seller `status='approved'` · ≥1 `product_variants.is_active` with `price>0` · for buying: `inventory.quantity - reserved ≥ 1` · for approval by an admin (V7.1): category + ≥1 image + priced active variant.

## 4. Seed system
Existing and **usable, not replaced**: `scripts/gen-sample-catalog.mjs` → `supabase/seed/sample_catalog.{json,sql}` → `import_sample_catalog(seller_id, payload, status)` (migration 20261217).
- IDs: sample ids are local (`p1`…); in the DB products get real UUIDs, matched on `(seller_id, external_ref='sample:<id>')`; variants by deterministic SKU `SMP-…`. Demo content is identifiable (`external_ref like 'sample:%'`, tag `sample`).
- Idempotent (re-run updates, never duplicates, never resets stock); never creates sellers/users; refuses non-approved sellers; operator-only (no API role can execute it); validated (price/qty/SKU/ref prefix); transactional (one function call). Existing tests cover these (`storefront.test.ts`).
- Dry run: no dedicated dry-run existed. Use the generator's JSON + `validateImportPayload` (src/lib/marketplace/catalog-import.ts) for structure, and `CATALOG_DIAGNOSTIC.sql` before/after. Importing as `draft` first (default) is the safe path; `active` only after you approve.
- Caveat: sample images are Unsplash URLs (external dependency); re-importing with status `draft` demotes already-active sample rows.
- **Nothing was inserted into production.** You must choose/approve a real seller yourself.

## 5. Homepage / sample links (fixed)
Cause: `OutfitCarousel`, `OutfitDetail`, `outfits/[id]/page.tsx` and `favorites` resolved outfit items through the bundled sample catalog (`getProductById`) even when Supabase is configured, producing `/products/view/?id=p1` links and sample prices for products that don't exist in the database. Fix: `src/lib/demo-products.ts#getDemoProductById` (sample catalog only in demo mode); database mode shows "اطلاعات محصول در دسترس نیست" and no link; the home carousel section is hidden when nothing resolves; swap alternatives are off in database mode; the server-rendered outfit page uses the server-safe `supabaseEnvConfigured()`. Product detail already rejects non-UUID ids without a request (`use-live-catalog.ts`), and cards and detail share the `/products/view/?id=<uuid>` convention.
Remaining: the Style Advisor (`src/lib/recommend.ts`, `StyleAdvisor.tsx`) and `try-on` still recommend from the sample catalog in database mode (not changed; needs a design decision to feed them from the live catalog). Outfits themselves (`src/data/outfits.ts`) reference sample ids: in database mode outfits are look inspiration only until outfit items are linked to real product UUIDs.

## 6. Images (fixed)
Outfit/gallery photos are external Unsplash URLs (`src/data/outfits.ts`); failures come from the CDN/hotlinking, not Supabase. `SafeImage` (used by cards/carousels) now: validates the reference (https/site path/data URI only), shows a **branded SETCHI placeholder** (4:5) instead of the grey one, and detects images that failed *before hydration* (missed `onError`). Real fix for outfit photos = host them yourself (public bucket or `public/`) — not done (no assets available). The root cause of each specific failing URL could not be tested from the sandbox (no outbound access to Unsplash).

## 7. `/seller` 404 (fixed)
`src/app/seller/page.tsx` forwards to `/seller/dashboard/`. Authentication is not duplicated: the seller layout's `SellerGate` still decides (anonymous → login prompt with `next=/seller/dashboard/`, non-seller → register, pending → blocked). Note: the redirect itself only runs once the gate allows access; others see the gate's message.

## 8. Customer data persistence (audit only; nothing migrated)
| Feature | Storage | Account-bound | Survives logout/device | Migration |
|---|---|---|---|---|
| Wardrobe items/outfits/prefs | IndexedDB (items) + localStorage `setchi_wardrobe_*_v1` | No | Same browser only | Needs `wardrobe_items`, `wardrobe_outfits` tables (owner-only RLS), photo bucket (private) |
| Favorites | localStorage | No | No | `favorites(user_id, product_id/outfit_id)` owner RLS; merge on login |
| Comments | localStorage `setchi_comments_v1` | No | No | `comments` with moderation state; public read of approved only |
| Saved outfits ("looks") | localStorage | No | No | `saved_looks(user_id, outfit_id, product_ids jsonb)` |
Style-advisor profile already syncs to Supabase (`style_profiles`, 20261226). Plan: one migration + a `sync` layer that merges local → account on first login; separate task, not done.

## 9. Order/payment readiness
`create_order` exists and is server-priced with stock reservation (commerce.sql; refuses non-active/zero-price variants); unpaid orders expire via `expire_pending_orders` (pg_cron schedule in 20261215 only if the extension exists — **verify in production**); cancel only works on unpaid orders. `confirm_order_paid` exists as a service-role hook, idempotent per gateway ref and amount-checked, **but no payment gateway integration, callback Edge Function, or refund flow exists** (commerce.sql: "no fake implementations"). Blockers for a real purchase: (1) approved seller + active catalog (section 1); (2) a payment gateway + verified callback; (3) pg_cron scheduling verified; (4) refund/settlement processes; (5) V7.1 migration set applied. Orders can be created and reserved today, but cannot be paid.

## 10. Priority list
1. Run `CATALOG_DIAGNOSTIC.sql` in production → confirm root cause. 2. Approve a real seller (admin, manual). 3. Import demo as `draft` into that seller, review, then activate — or create real products. 4. Apply migrations 25–28 via staging (PRODUCTION_SYNC.md). 5. Host outfit images. 6. Link outfits to real products. 7. Payment gateway. 8. Persist wardrobe/favorites.

## Tests (local simulation; none ran against real Supabase)
New: `catalog-diagnostic.test.ts` (7), `demo-products.test.ts` (4), `SafeImage.test.tsx` (6), `seller/page.test.tsx` (1), `OutfitCarousel.db-mode.test.tsx` (2). Existing: storefront query/approved-seller/active-variant/idempotency tests in `storefront.test.ts`. Not done: homepage empty-state UI test beyond the carousel, real RLS against hosted Supabase.
