> Phase 11 delta (diagnostic, unchanged verdict NOT RELEASE-READY): Inventory/RLS/Checkout reliability/Search/Persistence improved and tested on PGlite+PG16; Admin architecture, Payments, Deployment and real-Supabase verification remain the weakest domains.


# 12-domain evaluation — current as of Phase 9 (diagnostic; project is NOT RELEASE-READY)
Rating = portion of the intended production capability that works end to end. "Works" means shown by a test in this repository (doubles/PGlite/local PostgreSQL), NOT by a Supabase project: none was available. Phase 9 changed only domains 1, 4, 12 (+1 point each is NOT claimed: scores below are unchanged except where a concrete gap closed).

| # | Domain | Score | Works (evidence) | Missing / risks | Priority |
|---|---|---|---|---|---|
| 1 | Infrastructure & Backend | 6/10 | Schema, RLS, atomic `create_order`, reservation/expiry, ledger; new additive import + storefront-policy migrations; 136 SQL tests on PGlite (rls/commerce/storefront incl. inventory view + role matrix) + 19 real-PostgreSQL multi-connection tests | Never run on Supabase/PostgREST/pooler; pg_cron unverified; no Edge Functions/deploy pipeline | Critical |
| 2 | Users & Auth | 6/10 | Real Supabase Auth in the storefront (sign-up/in/out, e-mail-confirmation state, typed errors, `onAuthStateChange`, profile name, no role from the browser, local sessions rejected) — 22 tests against a fake client | Not run against a real project; no password reset; admin auth still browser-only (see 9) | Critical |
| 3 | Seller Panel | 2/10 | Ownership-safe RPCs, atomic registration | `/seller/*` UI is placeholder | High |
| 4 | Products & Catalog | 6/10 (stock counters now hidden; PostgREST shape still unverified) | DB catalog layer (variants, IRR→toman once, stock, loading/error/empty), idempotent sample import with real UUIDs | Other pages still use the local sample catalog; external Unsplash images; no image storage | High |
| 5 | Cart & Checkout | 6/10 | variant uuid in cart, per-variant stock/price, live resolution, server-priced online order with retry key, double-click guard, honest pending status (17 page tests) | Not demonstrated on staging; no payment step; no order history/addresses | Critical |
| 6 | Payments & Finance | 5/10 | bigint IRR, attempts, provider-verified settlement logic (test double), expiry-aware confirmation, immutable ledger | No provider/initiation/callback; no refunds/settlements | Critical |
| 7 | Shipping & Tracking | 3/10 | `seller_ship_order` RPC | No tracking/carrier/logistics UI | Medium |
| 8 | Returns & Support | 1/10 | Static policy pages | No return/refund lifecycle | High |
| 9 | Admin Panel | 2/10 | Broad demo UI + demo-only warning | Auth/data in browser storage | Critical |
| 10 | Wardrobe & Recommendations | 6/10 | Engine, IndexedDB with corruption handling | Device-local; reads the local sample catalog | Low |
| 11 | UX/UI | 5/10 | RTL Persian UI; new loading/error/empty/login-required states | No browser E2E run | Medium |
| 12 | Security, Testing & Performance | 6/10 | RLS/RPC restrictions + tests, service_role scan, 483 tests (464 + 19 real-PG), `engines.node` | Admin authorization client-side; no Supabase verification; no provider tests; no E2E; 2 npm advisories (PostCSS in next) | Critical |

Unweighted mean ≈ 4.5/10 (was ≈ 4.0) — informational only; the missing payment, the browser-only admin and the absence of any Supabase staging run each block release.

Phase 9: no domain score rises, because the phase's purpose (real Supabase proof) could not be performed. Closed: customer-readable `quantity`/`reserved`. Release verdict: **NOT RELEASE-READY**.

Phase 10: Users & Auth 6→6 (admin entry via Supabase Auth added but unverified); Products & Catalog 6→6 (search added, unverified on Supabase); UX/UX 5→5 (hero/fonts fixed, no browser run). Admin Panel stays 2/10 (data still browser-local). Verdict: **NOT RELEASE-READY**.
