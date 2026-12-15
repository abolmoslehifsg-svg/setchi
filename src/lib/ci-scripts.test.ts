import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPublicEnv } from "../../scripts/check-public-env.mjs";

const jwt = (role: string) =>
  `h.${Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url")}.s`;

describe("scripts/check-public-env", () => {
  it("allows an unconfigured build (local-only) with a warning, unless REQUIRE_SUPABASE", () => {
    const r = checkPublicEnv({});
    expect(r.ok).toBe(true);
    expect(r.warnings).toHaveLength(1);
    expect(checkPublicEnv({ require: true }).ok).toBe(false);
  });
  it("accepts a proper url + anon JWT", () => {
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: jwt("anon") })).toMatchObject({ ok: true, errors: [] });
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: "sb_publishable_abc" }).ok).toBe(true);
  });
  it("refuses service_role / secret keys, placeholders, half configuration and plain http", () => {
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: jwt("service_role") }).errors[0]).toMatch(/service_role/);
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: "sb_secret_abc" }).ok).toBe(false);
    expect(checkPublicEnv({ url: "https://YOUR_PROJECT.supabase.co", key: jwt("anon") }).ok).toBe(false);
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: "your_anon_key" }).ok).toBe(false);
    expect(checkPublicEnv({ url: "https://abc.supabase.co" }).ok).toBe(false);
    expect(checkPublicEnv({ key: jwt("anon") }).ok).toBe(false);
    expect(checkPublicEnv({ url: "http://abc.supabase.co", key: jwt("anon") }).ok).toBe(false);
    expect(checkPublicEnv({ url: "https://abc.supabase.co", key: "a.b.c" }).ok).toBe(false);
  });
});

function walk(dir: string, out: string[] = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|jsx?)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}

describe("basePath safety (static scan of src)", () => {
  const files = walk(join(__dirname, ".."));
  it("no plain <a href> / <img src> / fetch() points at a root-absolute path (they would ignore /setchi)", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const re of [/<a\b[^>]*\bhref="\/(?!\/)/g, /<img\b[^>]*\bsrc="\/(?!\/)/g, /\bfetch\(\s*["'`]\/(?!\/)/g, /\bnew Image\(\)\.src\s*=\s*["'`]\/(?!\/)/g]) {
        if (re.test(text)) offenders.push(`${f}: ${re}`);
      }
    }
    expect(offenders).toEqual([]);
  });
  it("only next/link, router.push and path-derived redirects navigate internally", () => {
    const bad = files.filter((f) => /window\.location\.(href|assign|replace)\s*(=|\()\s*["'`]\/(?!\/)/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
