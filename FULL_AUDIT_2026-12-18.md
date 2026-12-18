# SETCHI — Full bug/security review (2026-12-18)

## Changes made in this review

1. `src/app/admin/categories/page.tsx`: in Supabase mode, categories are now read/inserted/deleted from `public.categories` instead of silently using browser localStorage. The existing `categories_admin` RLS policy is the authorization boundary. In demo mode, local storage remains but the UI explicitly labels it as demo-only. Deletes blocked by product foreign keys are reported instead of pretending success.
2. `src/components/ProductDetail.tsx`: database products now display their database-provided Persian category name (`categoryFa`) instead of looking up only the local built-in category dictionary. This fixes custom-category product details.

## Findings — still open

### Critical / release blockers

- **Live database function drift:** the live `public.admin_save_product` definition does not match the repository migration `supabase/migrations/20261223_admin_products.sql`. The live version inspected during this audit is missing several validations present in the repository migration: maximum 8 images, maximum 20 tags, duplicate size/color variant rejection, and the requirement that an active product have at least one active variant. It also has weaker price-increase bounds than the repository SQL. Do not treat the ZIP migration and live database as identical. A dedicated, reviewed reconciliation migration is required.
- **`storefront_stock` SECURITY DEFINER view:** Supabase Security Advisor reports this as critical. The view currently returns only `variant_id`, `product_id`, and `available` for active products from approved sellers, which limits exposure, but it still bypasses caller RLS on underlying tables. Keep the issue open until the view is redesigned around least-privilege access and tested through real anonymous PostgREST requests.
- **No payment gateway or refunds:** checkout can create pending-payment orders, but there is no real payment provider callback/verification and no complete refund workflow. This is not a production marketplace checkout.
- **Admin authentication is only as safe as the deployed build configuration:** if Supabase public env vars are absent at build time, the app deliberately falls back to local demo authentication. That mode is not a security boundary. Production deployment must fail closed when Supabase is absent (`REQUIRE_SUPABASE=true`) and verify the actual built artifact.

### High priority

- **Seller Center is placeholder:** `src/app/seller/products/page.tsx` and `src/app/seller/register/page.tsx` explicitly remain scaffolding; seller product/order/settings workflows are not complete.
- **Other admin modules remain browser-local:** CMS, finance, logistics, team, outfits, fonts, and much of dashboard analytics are not a shared database-backed admin system. The dashboard itself labels some metrics as local/approximate.
- **Real Supabase end-to-end testing remains incomplete:** PostgREST embedded relations, Auth JWT/role checks, Storage upload/delete policies, checkout with real sessions, and scheduled order expiry were not exercised in a browser against the deployed project.
- **Legacy local categories are not migrated automatically:** any custom categories saved in a browser before this change remain in that browser's localStorage and must be recreated/imported into Supabase.

### Medium / operational

- **Static export architecture:** `next.config.ts` uses `output: "export"`; all server-only functionality and dynamic runtime endpoints must live outside this Next.js static bundle (e.g. Supabase RPC/Edge Functions). Dynamic product links correctly use `/products/view/?id=...`; the legacy `[id]` route is generated only for seed products.
- **Deployment workflows differ:** `.github/workflows/deploy.yml` deploys GitHub Pages under `/setchi`; this does not prove that the Cloudflare Pages deployment has matching build variables, base path, Node version, or artifact.
- **Node/toolchain mismatch:** repository requires Node `>=22.22.2` and `.nvmrc` is `22.22.2`, while this audit runtime is Node `22.16.0`. `npm ci` timed out, so typecheck, lint, Vitest, and production build could not be rerun. No claim of passing tests is made.
- **Dependency advisories:** prior project notes mention PostCSS/Next dependency advisories. A fresh `npm audit` could not be completed here, so current advisory count/severity remains unverified.

## Checks performed

- ZIP integrity check passed (`unzip -t`).
- Source scan found no committed `.env.local`, no service-role key, and no secret-looking Supabase key in the source tree. `.env.local.example` contains placeholders only.
- Reviewed Next config, GitHub Pages workflow, Supabase client, admin auth, category policies, product RPC client, SQL migration, storefront catalog/search, cart flow, seller pages, and production-readiness notes.
- Read-only live Supabase inspection confirmed migration history through `20261224_seed_builtin_categories`, `product_images.storage_path`, admin RPC grants (no `anon` EXECUTE), six built-in categories, and the `storefront_stock` Advisor finding.

## Verdict

**Not release-ready.** The two frontend defects listed under changes are fixed in this ZIP. The live SQL drift, SECURITY DEFINER view, payment/refund gap, placeholder seller/admin areas, and missing real end-to-end verification remain release blockers.
