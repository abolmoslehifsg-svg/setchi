# Style Advisor refinement — integration

## New files (copy as-is)
- src/lib/style-advisor/sizing.ts, colors.ts, outfits.ts
- src/lib/style-advisor/sizing.test.ts, advice.test.ts
- src/components/style-advisor/StyleAdvisorRefined.test.tsx

## Modified files (diff only; apply from the repo root)
    patch -p1 < modified-files.patch      # or: git apply modified-files.patch
Touches ONLY: src/lib/style-advisor/engine.ts, src/lib/style-advisor/engine.test.ts, src/components/style-advisor/StyleAdvisor.tsx.
The patch is made against the v1 files delivered earlier. If you changed them, apply hunk by hand.
engine.test.ts: one assertion changed (sizeHints toEqual -> toMatchObject, same expected values; hints now also carry alternatives/approximate).

## Deleted files: none.  profile.ts unchanged.

## Header.tsx (only if the link is missing)
In the MORE array, after the "پرو مجازی" item add:
    { href: "/style-advisor/", label: "مشاور استایل" },

## Database: no migration delivered
The schema has no per-product measurements, so every product is "no chart" -> sizes are labelled approximate.
The engine already reads `sizeChart` if a product has it. Smallest optional extension (NOT implemented):
    alter table products add column size_chart jsonb;   -- {"M":{"chestCm":114,"shouldersCm":48,"lengthCm":70}, ...} garment cm, full circumference
plus: select/map it in catalog-client into `LiveProduct.sizeChart`, and a chart editor in the admin product form.
