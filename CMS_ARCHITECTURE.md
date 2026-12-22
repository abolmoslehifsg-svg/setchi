# SETCHI CMS / Visual page builder — architecture audit and status (V7.2)

**Honest scope statement.** The brief describes a complete visual builder (editor, live preview, media library, design tokens, AI operator, E2E). This delivery implements **Phase 1 (audit) and Phase 2 (foundation)** completely and verifies them locally. **Phases 3–7 are NOT implemented.** Nothing here has been run against a real Supabase project or deployed to Cloudflare. The final acceptance workflow (open CMS → edit hero → preview → publish → public site → restore) **cannot be demonstrated yet**: there is no editor UI.

## 1. Audit of the current project
| Area | Finding |
|---|---|
| Existing "CMS" (`src/lib/cms/*`, `/admin/cms/*`, `/admin/content`, `src/lib/site-content.ts`) | Stores pages, posts, menus, media, settings and homepage text in the **owner's browser localStorage** (`setchi_cms_*_v2`, `setchi_site_content_v2`). Edits are visible **only in that browser**; visitors never see them. It cannot "publish". |
| Homepage (`HomeHero`, `HomeSections`) | Hardcoded layout/markup; only text/colors/images come from `site-content` (localStorage). Product/outfit sections use runtime data. |
| Other pages (shop, categories, lookbook, about, outfits) | Hardcoded React routes; dynamic data from Supabase (products) or bundled data (outfits). |
| Design tokens | CSS variables in `src/app/globals.css` (`--background`, `--primary`, `--accent`, …) + `brand-*` variables; fonts via `src/lib/fonts.ts`. No DB-backed theme. |
| Supabase | No CMS tables existed. Admin = `profiles.role in (admin, super_admin)` (`is_admin()`), banned check `is_not_banned()`. Storage buckets: `product-images` (admin + seller policies), `style-photos` (private). |
| Deployment | Next.js static export (`output: "export"`) on Cloudflare Pages (root) / GitHub Pages (`/setchi`). Supabase rows do **not** change static HTML, so published content must be fetched **at runtime** by the browser. |
| Tests/build | Vitest (jsdom, PGlite). No Playwright/Cypress in the repo → browser E2E not available. |
**Decision:** do not extend the localStorage CMS (it can never publish) and do not delete it (still used by the admin UI and demo mode; removing it is out of scope). The new Supabase-backed page builder lives beside it under distinct names (`cms_*` tables, `src/lib/page-builder`, `src/components/page-builder`, route `/p/`). Migrating the old localStorage pages is a later decision for you.

## 2. What was built (Phase 2)
`Page schema → validation → component registry → React renderer → website`
- **DB** `supabase/migrations/20261229_cms_foundation.sql` (+ `migrations_down`): `cms_pages`, `cms_page_revisions` (immutable once published; trigger-enforced), `cms_audit_log`; RPCs `cms_create_page`, `cms_save_draft` (autosave target, optimistic concurrency, error 40001 on conflict), `cms_publish` (single transaction, re-validates, supersedes the previous revision), `cms_restore_revision` (copy → new draft; `p_publish=true` = rollback), `cms_update_page_meta` (SEO + OG image), `cms_archive_page`, public `cms_get_published(slug)`. All write RPCs are admin-only in the function body (`is_admin()` + `is_not_banned()`), EXECUTE denied to PUBLIC/anon, `search_path = public, pg_temp`. Tables: select-only for API roles; public RLS shows only the published revision of a published page; drafts and the audit log are admin-only. The DB validates structure (≤256 KB, ≤60 sections, unique ids, section-type allowlist, slug and og_image rules).
- **Types/validation** `src/lib/page-builder/`: typed definitions drive both validation and (future) property panels; strict `validatePage` (save/publish), lenient `sanitizeForRender` (public: unknown/invalid sections skipped, bad props → defaults, newer schema → fallback), `migratePage` hook (schemaVersion), pure editing ops (add/remove/duplicate/move/hide/rename/set props), RPC client with typed error mapping. No Zod added (the project has none).
- **Components/renderer** `src/components/page-builder/`: `PageRenderer` + registry of **6 section types** (hero, rich-text, image-text, steps, category-grid, cta-banner) using the existing design tokens and `SafeImage`; per-section error boundary; plain text only (no HTML injection); links through `safeHref`, images through `safeMediaSrc`; backgrounds/visibility from fixed token options (no free CSS).
- **Public route** `/p/?slug=<slug>`: static shell + runtime fetch of the published revision; clear states for loading/not found/unconfigured/error; sets `document.title` from SEO title.

## 3. Feature status
| Feature | Status |
|---|---|
| Page/revision/audit schema, RLS, RPCs, rollback script | Implemented and tested locally (PGlite) — **not production-verified** |
| Draft/published separation, atomic publish, immutability | Implemented and tested locally |
| Revision restore / rollback (RPC level) | Implemented and tested locally; no UI |
| Optimistic concurrency / conflict detection | Implemented and tested locally; no UI |
| Autosave | RPC-level only (in-place draft updates); **no debounced client autosave/UI** |
| Typed schema, validation, registry, renderer, unknown-section fallback | Implemented and tested |
| Public runtime rendering route `/p/` | Implemented; unit-tested only partly (renderer yes, route shell not) |
| SEO fields (title/description/OG) | Stored + title applied client-side; OG tags are **not** emitted server-side (static export) |
| Section library | Partially implemented: 6 types. **Not** included: product carousel/featured products, lookbook/outfit collection, newsletter, testimonials, FAQ, gallery, video, footer/navigation (need code or data integration) |
| Existing pages editable (home, shop, lookbook, about…) | **Not implemented.** Only new pages created via RPC and viewed at `/p/?slug=`. The hardcoded homepage is not driven by the new schema |
| Visual editor (structure panel, drag-and-drop, properties panel, live preview, device modes) | **Not implemented** (ops + definitions that would drive it exist) |
| Design-token editor | Not implemented |
| Media library | Not implemented (no table/bucket yet) |
| AI operator | Not implemented (patch ops are pure functions suitable for it; no provider integrated, no paid dependency added) |
| Real Supabase integration tests, browser E2E | Not implemented / not possible here |

## 4. Security notes
Only admins/super_admins write; sellers, customers, anonymous and banned admins are refused (tested). No service_role in code. localStorage is not used for authorization. Content cannot carry HTML/JS: the renderer prints text as text and validates URLs. Remaining risks: DB validates structure only (props are validated by TypeScript before save and again at render — a malicious admin using raw RPC could store arbitrary prop *values*, which the renderer then sanitises); `cms_get_published` is world-readable by design; no rate limiting; `cms_audit_log` grows unbounded; the page route is client-rendered (no SSR/SEO for non-JS crawlers).

## 5. Manual steps required
Apply `20261229` through staging (see PRODUCTION_SYNC.md). Create pages with `select public.cms_create_page('about-us','عنوان', '<json>'::jsonb);` as an admin user in the SQL editor session impersonating an admin (RPCs check `auth.uid()`; the plain SQL editor has no `auth.uid()` and will answer "not allowed" by design). Until the editor exists, content is authored as JSON through `saveDraft`/`publishPage` calls from the admin session.

## 6. Recommended next phases
3 editor shell (structure panel + properties panel generated from `SECTION_DEFS` + preview using `PageRenderer` + device frames) → 5 autosave/publish/history UI → 4 media + SEO → home/about integration through registry-backed wrappers → 6 AI patches → 7 E2E (needs Playwright).

## 7. v7.3 addendum — shared site settings (canonical public content)
The home-page texts, footer, **contact details** and theme are now stored in this CMS: the published revision of the page `site-settings` (`content.settings`), written only by `cms_publish_site_settings` (admin-only, atomic, validated in SQL, optimistic concurrency, one immutable revision per publish) and read publicly through `cms_get_published('site-settings')`. `src/lib/site-content.ts` keeps its API but is backed by this shared source whenever Supabase is configured (always, in production builds); `localStorage` remains only for an unsubmitted editor draft and for the documented local-only dev mode. Details, limits and tests: `docs/V7.3_PRODUCTION_INTEGRATION_AUDIT.md`. Still **not** done: editor UI for page-builder pages, media library, server-side drafts for settings, retiring the legacy localStorage CMS.
