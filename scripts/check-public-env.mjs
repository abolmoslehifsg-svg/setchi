// Validates the NEXT_PUBLIC_SUPABASE_* values BEFORE they are baked into the public bundle.
// Usage:
//   node scripts/check-public-env.mjs --require     PRODUCTION: refuse a build without a valid Supabase configuration
//   node scripts/check-public-env.mjs               local/preview: a missing configuration is only a warning (local-only mode)
// REQUIRE_SUPABASE=true in the environment is equivalent to --require. Values are NEVER printed, only the variable names.
import { pathToFileURL } from "node:url";

function jwtRole(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return undefined; // looks like a JWT but is not decodable
  }
}

/** @returns {{ ok: boolean, errors: string[], warnings: string[] }} */
export function checkPublicEnv({ url = "", key = "", require = false } = {}) {
  const errors = [];
  const warnings = [];
  url = url.trim();
  key = key.trim();

  if (!url && !key) {
    (require ? errors : warnings).push(
      require
        ? "Supabase is REQUIRED for this build but not configured: set NEXT_PUBLIC_SUPABASE_URL (repository variable) and NEXT_PUBLIC_SUPABASE_ANON_KEY (repository secret). A local-only build must never be deployed."
        : "Supabase is not configured: the site is built in local-only mode (no accounts, no marketplace). Never deploy this build."
    );
    return { ok: errors.length === 0, errors, warnings };
  }
  if (!url || !key) errors.push("Set BOTH NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (only one is set).");
  if (url) {
    if (/YOUR_PROJECT/i.test(url)) errors.push("NEXT_PUBLIC_SUPABASE_URL still contains the YOUR_PROJECT placeholder.");
    else if (!/^https:\/\//.test(url)) errors.push("NEXT_PUBLIC_SUPABASE_URL must start with https://");
    else if (!/\.supabase\.(co|in)\/?$/.test(url)) warnings.push("NEXT_PUBLIC_SUPABASE_URL is not a *.supabase.co address (custom domain?).");
  }
  if (key) {
    if (key === "your_anon_key") errors.push("NEXT_PUBLIC_SUPABASE_ANON_KEY is still the placeholder.");
    else if (/^sb_secret_/i.test(key)) errors.push("The key is a SECRET key (sb_secret_...). Only the anon/publishable key may be public.");
    else {
      const role = jwtRole(key);
      if (role === undefined) errors.push("The key looks like a JWT but cannot be decoded.");
      else if (role !== null && role !== "anon") errors.push(`The key has role "${role}". Only the "anon" key may be public — never service_role.`);
      else if (role === null && !/^sb_publishable_/i.test(key)) warnings.push("The key is not a recognisable anon JWT or sb_publishable_ key.");
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = checkPublicEnv({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    require: process.env.REQUIRE_SUPABASE === "true" || process.argv.includes("--require"),
  });
  for (const w of r.warnings) console.log(`::warning::${w}`);
  for (const e of r.errors) console.log(`::error::${e}`);
  process.exit(r.ok ? 0 : 1);
}
