# Cloudflare Pages — deployment checklist (separate from GitHub Pages)

Status: **NOT VERIFIED** — no access to the Cloudflare dashboard from the authoring environment. `deploy.yml` only deploys GitHub Pages (`/setchi` base path); a green run there says nothing about Cloudflare.

| Setting | Value (from the repository) | Why |
|---|---|---|
| Production branch | `main` | |
| Framework preset | None / Next.js **static export** (not the Next-on-Pages adapter) | `next.config.ts` has `output: "export"`, `trailingSlash: true`, `images.unoptimized` |
| Build command | `npm run build:production` | runs `check-public-env.mjs --require`, `next build`, `check-build-supabase.mjs out --require`; fails if Supabase is missing/invalid or the bundle is local-only |
| Build output directory | `out` | |
| Root directory | repository root | |
| `NODE_VERSION` | `22` (repo pins `.nvmrc` 22.22.2; `engines` ≥ 22.22.2 — if the build complains, set `22.22.2`) | |
| `NEXT_PUBLIC_BASE_PATH` | **leave unset/empty** | `/setchi` is for GitHub Pages only; setting it breaks every asset path on a root domain |
| `NEXT_PUBLIC_SUPABASE_URL` | project URL (plain-text variable) | baked into the bundle at build time |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key only | never `service_role` / `sb_secret_*` |
| `REQUIRE_SUPABASE` | not needed with `build:production` | |

Notes: variables are inlined at build time — changing them requires a new deployment. No server runtime exists (static), so payment callbacks cannot live here. Optional: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_ORDER_TELEGRAM`, `NEXT_PUBLIC_ORDER_WHATSAPP` (see `SETUP-FA.md`).

Before the first deploy: (1) apply migrations in `PRODUCTION_SYNC.md` order incl. `20261230` (after a backup, ideally on staging); (2) set the two Supabase variables for **Production** (and Preview, if previews should work); (3) deploy.
After deploy (manual smoke tests): open `/`, `/products/`, `/contact/`, `/admin/` login; confirm the footer/contact show the published values; sign in as admin → `/admin/content/` shows "نسخهٔ منتشرشده N" after the first publish and the change appears in a private window (different browser) — this is the CMS persistence proof; open DevTools → Network: requests go to your Supabase host; no `/setchi/` in any URL; view-source contains no `service_role`.

## Supabase Auth settings required by v7.5 (not verifiable from the repository)
- Auth → URL Configuration: add `https://<domain>/auth/reset/` and `https://<domain>/account/settings/` (and the `/setchi/...` equivalents for GitHub Pages) to the Redirect URLs allow-list; otherwise password-reset and e-mail-change links will not work.
- Auth → SMTP: configure a real sender; the default Supabase mailer is rate-limited and not for production.
