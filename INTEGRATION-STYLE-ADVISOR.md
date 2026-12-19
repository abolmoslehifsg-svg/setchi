# SETCHI Style Advisor — integrated version

The Style Advisor refinement is already integrated in this archive.

## Integrated files

- `src/lib/style-advisor/engine.ts` and `engine.test.ts` contain the refined recommendation engine and tests.
- `src/lib/style-advisor/profile.ts` and `profile.test.ts` retain profile validation and optional on-device persistence.
- `src/lib/style-advisor/colors.ts`, `sizing.ts`, and `outfits.ts` contain the separated colour, sizing, and outfit logic.
- `src/lib/style-advisor/advice.test.ts` and `sizing.test.ts` cover the new logic.
- `src/components/style-advisor/StyleAdvisor.tsx` contains the refined UI.
- `src/components/style-advisor/StyleAdvisorRefined.test.tsx` covers the refined component.
- `src/components/Header.tsx` includes the `/style-advisor/` navigation link.
- `src/app/style-advisor/page.tsx` routes to the advisor component.

## Important limitations

- Product-level `sizeChart` is an optional TypeScript extension only. The current database/catalog schema does not provide product size charts, so current products without that data receive approximate sizing, not verified sizing.
- Photo selection is local preview only. No photo is uploaded, persisted, or analysed.
- Colour suggestions are based on selected colour/style preferences, not skin, hair, or eye analysis.
- No database migration or external AI service is included.

## Verification

Run these commands from the project root using Node.js `22.22.2` or newer:

```bash
npm ci
npm run typecheck
npm run lint
npm run test
npm run build
```

Do not treat this archive as release-verified until all four project checks complete successfully in the target environment. The build and tests were not verified in the packaging environment because its installed Node.js version was `22.16.0` (below the project's declared minimum) and dependency installation timed out.
