# SETCHI V7.1 — Cleanup report (report only; NOTHING was deleted)

| Class | File(s) | Evidence |
|---|---|---|
| Definitely unused (safe to delete after your review) | `src/components/Header.tsx.orig` | stale backup; not imported; Header.tsx supersedes it |
| Definitely unused | `src/colors.ts`, `src/outfits.ts` | byte-identical to `src/lib/style-advisor/` copies; imported only by each other |
| Possibly unused | `src/sizing.ts` | identical except one import path; used only by `src/outfits.ts` and `src/sizing.test.ts` (both root duplicates) |
| Possibly unused (duplicate tests, still run) | `src/sizing.test.ts`, `src/advice.test.ts`, `src/StyleAdvisorRefined.test.tsx` | identical to tests in `src/lib/style-advisor/` and `src/components/style-advisor/`; deleting reduces test count |
| Possibly unused | `src/assets/hero-outfit.jpg`, `.svg` | not imported; HomeHero uses `/home/hero-outfit.jpg` from `public/` |
| Removed in v7.5 | `src/modified-files.patch`, `src/INTEGRATION-REFINEMENT.md`, `integrate-style-advisor.sh`, `integration-assets/` (logo zip + patch), `INTEGRATION-STYLE-ADVISOR.md`, `Header.tsx.orig`, stray `src/{colors,outfits,sizing}.ts` and duplicate tests | verified already applied / byte-identical to files in the tree before deletion |
| Historical/reference (required for history) | `supabase/migrations/20261223_admin_products.applied-live.sql` | marker for a migration applied live; not replayable |
| Required | `src/assets/about-store.svg` (used by AboutImage), all migrations, `migrations_down/*` | in use |
Recommendation: remove the "definitely unused" group in a separate commit with a green CI; keep the rest until the style-advisor work is closed out.
