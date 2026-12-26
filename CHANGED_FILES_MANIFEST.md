> Historical (v7.3). The delivered archive is a complete project, not a patch; do not merge this list by hand.

# CHANGED_FILES_MANIFEST — SETCHI v7.3 patch

Baseline: GitHub main 60c2071dec6f3cb8be7a081a1133cbab7f6e37db. Extract over the repository root (paths preserved). Deleted files: **none**.

## Modified (complete final contents)
- `.github/workflows/deploy.yml`
- `CHANGELOG.md`
- `CMS_ARCHITECTURE.md`
- `PRODUCTION_SYNC.md`
- `package.json`
- `scripts/check-public-env.mjs`
- `src/app/admin/content/page.tsx`
- `src/app/admin/fonts/page.tsx`
- `src/components/ContactMethods.test.tsx`
- `src/components/SiteThemeApplier.tsx`
- `src/lib/contact-settings.test.ts`
- `src/lib/site-content.ts`
- `src/lib/use-contact-settings.ts`
- `supabase/reconcile/PRODUCTION_DRIFT_AUDIT.sql`
- `supabase/tests/cms-foundation.test.ts`

## New
- `docs/CLOUDFLARE_DEPLOYMENT_CHECKLIST.md`
- `docs/V7.3_PRODUCTION_INTEGRATION_AUDIT.md`
- `scripts/check-build-supabase.d.mts`
- `scripts/check-build-supabase.mjs`
- `src/app/admin/content/page.shared.test.tsx`
- `src/app/contact-shared.test.tsx`
- `src/lib/ci-production.test.ts`
- `src/lib/shared-site-content.test.ts`
- `src/lib/shared-site-content.ts`
- `src/lib/site-content.shared.test.ts`
- `supabase/migrations/20261230_cms_site_settings.sql`
- `supabase/migrations_down/20261230_cms_site_settings.down.sql`
- `supabase/tests/cms-site-settings.test.ts`
- `CHANGED_FILES_MANIFEST.md` (this file)

## Why
- CI/scripts/package.json: mandatory Supabase in production builds (+ post-build guard, `build:production`).
- migration 20261230 (+down), drift audit regenerated, cms tests: shared site settings in existing CMS tables.
- site-content.ts, shared-site-content.ts, SiteThemeApplier, use-contact-settings, admin content/fonts: shared source + real publish reporting (all public consumers follow through `loadSiteContent()`, unchanged).
- Contact tests: default phone is now empty, tests configure one explicitly.
- Docs: audit, Cloudflare checklist, PRODUCTION_SYNC, CMS_ARCHITECTURE, CHANGELOG.

## Indirect effects
Footer, HomeHero, HomeSections, HowItWorks, Header, ContactMethods, /support, /collaborate are NOT edited but now receive shared content through `loadSiteContent()`. Default `contactPhone` changed to empty (behaviour change).

No unrelated modifications.

## v7.4 (admin Supabase integration) — see docs/ADMIN_SUPABASE_INTEGRATION_RESULTS.md
