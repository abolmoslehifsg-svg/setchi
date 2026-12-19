# Style Advisor — integration

New files: copy the folders `src/` from this ZIP into the project root (all files are NEW, nothing is overwritten).

One existing file to change — src/components/Header.tsx, inside `const MORE = [ ... ] as const;`,
after the line  { href: "/try-on/", label: "پرو مجازی" },  add:

  { href: "/style-advisor/", label: "مشاور استایل" },

No database migration, no new dependency.
Check: npm run typecheck && npm run lint && npm test && npm run build
