// Post-build guard: proves that the exported bundle really contains the Supabase configuration (i.e. it is NOT a local-only build).
// Usage (after `npm run build`):  REQUIRE_SUPABASE=true node scripts/check-build-supabase.mjs [outDir]
// It reads NEXT_PUBLIC_SUPABASE_URL from the environment only to look for its host name inside out/_next; nothing is printed except
// pass/fail. Without REQUIRE_SUPABASE=true / --require it only reports.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|html|txt)$/.test(f)) yield p;
  }
}

/** @returns {{ ok: boolean, message: string }} */
export function checkBuiltBundle(outDir, url) {
  let host = "";
  try { host = new URL(String(url ?? "").trim()).host; } catch { /* handled below */ }
  if (!host) return { ok: false, message: "NEXT_PUBLIC_SUPABASE_URL is missing or not a URL, so the bundle cannot be checked." };
  if (!existsSync(outDir)) return { ok: false, message: `${outDir} does not exist (run the build first).` };
  let sawHost = false;
  for (const f of walk(outDir)) {
    const t = readFileSync(f, "utf8");
    // the supabase-js library itself mentions the "sb_secret_" prefix, so only a full key-shaped token counts
    if (/service_role|sb_secret_[A-Za-z0-9_-]{20,}/i.test(t)) return { ok: false, message: "a privileged-key marker (service_role / a full sb_secret_ key) is present in the export." };
    if (t.includes(host)) sawHost = true;
  }
  return sawHost
    ? { ok: true, message: "the export contains the configured Supabase host (not a local-only build)." }
    : { ok: false, message: "the export does NOT contain the Supabase host: it was built in local-only mode and must not be deployed." };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const require = process.env.REQUIRE_SUPABASE === "true" || process.argv.includes("--require");
  const r = checkBuiltBundle(args[0] ?? "out", process.env.NEXT_PUBLIC_SUPABASE_URL);
  console.log(`${r.ok ? "" : require ? "::error::" : "::warning::"}check-build-supabase: ${r.message}`);
  process.exit(r.ok || !require ? 0 : 1);
}
