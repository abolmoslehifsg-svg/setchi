#!/usr/bin/env bash
# Run from the repo root. Usage: bash integrate-style-advisor.sh <dir with the 8 delivered files>
# 1) removes misplaced copies directly under src/  2) puts files where their relative imports resolve
# 3) applies modified-files.patch (dry run first)   4) adds the Header link only if missing
set -euo pipefail
SRC="${1:?directory containing the delivered files}"
[ -f package.json ] && [ -d src ] || { echo "run from the repo root"; exit 1; }
LIB=src/lib/style-advisor; CMP=src/components/style-advisor
mkdir -p "$LIB" "$CMP"
for f in sizing.ts colors.ts outfits.ts sizing.test.ts advice.test.ts; do rm -f "src/$f"; cp "$SRC/$f" "$LIB/$f"; done
rm -f src/StyleAdvisorRefined.test.tsx; cp "$SRC/StyleAdvisorRefined.test.tsx" "$CMP/"
for f in engine.ts engine.test.ts StyleAdvisor.tsx StyleAdvisor.test.tsx; do [ -f "src/$f" ] && { echo "misplaced src/$f exists - remove it manually (it is a stray copy)"; exit 1; }; done
if grep -q "advice.test" "$LIB/engine.ts" 2>/dev/null; then echo "engine.ts already patched"; else
  patch -p1 --dry-run < "$SRC/modified-files.patch" >/dev/null && patch -p1 < "$SRC/modified-files.patch"
fi
if ! grep -q '"/style-advisor/"' src/components/Header.tsx; then
  grep -q 'label: "پرو مجازی" },' src/components/Header.tsx || { echo "Header anchor not found: add the link by hand"; exit 1; }
  awk '{print} /label: "پرو مجازی" \},/ && !d {match($0,/^[ \t]*/); print substr($0,1,RLENGTH) "{ href: \"/style-advisor/\", label: \"مشاور استایل\" },"; d=1}' src/components/Header.tsx > src/components/Header.tsx.new && mv src/components/Header.tsx.new src/components/Header.tsx
fi
echo done
