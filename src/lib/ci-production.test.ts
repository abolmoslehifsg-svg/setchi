// Production CI guards. These run the real scripts as child processes with a controlled environment. The "keys" below are
// synthetic test values (not credentials) generated in the test itself.
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkBuiltBundle } from "../../scripts/check-build-supabase.mjs";
import { checkPublicEnv } from "../../scripts/check-public-env.mjs";

const root = join(__dirname, "../..");
const jwt = (role: string) => `h.${Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url")}.s`;
const run = (script: string, args: string[], env: Record<string, string>) =>
  spawnSync(process.execPath, [join(root, "scripts", script), ...args], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });

describe("production build requires Supabase (check-public-env --require)", () => {
  it("fails with no configuration at all, naming the exact variables to set (and no values)", () => {
    const r = run("check-public-env.mjs", ["--require"], {});
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(r.stdout).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });
  it("REQUIRE_SUPABASE=true is equivalent to the flag; without either, local-only mode is a warning (documented development mode)", () => {
    expect(run("check-public-env.mjs", [], { REQUIRE_SUPABASE: "true" }).status).toBe(1);
    const dev = run("check-public-env.mjs", [], {});
    expect(dev.status).toBe(0);
    expect(dev.stdout).toContain("::warning::");
    expect(dev.stdout).toContain("Never deploy");
  });
  it("fails when only one of the two values is set", () => {
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" }).status).toBe(1);
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") }).status).toBe(1);
  });
  it("rejects privileged keys, placeholders and non-https URLs", () => {
    const url = "https://abc.supabase.co";
    for (const key of [jwt("service_role"), "sb_secret_abcdef", "your_anon_key", "a.b.c"]) {
      expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key }).status, key).toBe(1);
    }
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: "http://abc.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") }).status).toBe(1);
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: "https://YOUR_PROJECT.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") }).status).toBe(1);
  });
  it("passes with a well-formed URL and an anon / publishable key", () => {
    const url = "https://abc.supabase.co";
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") }).status).toBe(0);
    expect(run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_abc" }).status).toBe(0);
  });
  it("never prints the values it validates (even when it rejects them)", () => {
    const secret = jwt("service_role");
    const r = run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: "https://private-project-ref.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: secret });
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).not.toContain(secret);
    expect(r.stdout + r.stderr).not.toContain("private-project-ref");
    const ok = run("check-public-env.mjs", ["--require"], { NEXT_PUBLIC_SUPABASE_URL: "https://private-project-ref.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon") });
    expect(ok.stdout + ok.stderr).not.toContain("private-project-ref");
  });
  it("the library function mirrors the CLI", () => {
    expect(checkPublicEnv({ require: true }).ok).toBe(false);
    expect(checkPublicEnv({ require: true }).errors[0]).toMatch(/REQUIRED/);
  });
});

describe("a local-only build can never be deployed (check-build-supabase)", () => {
  const mkOut = (js: string) => { const d = mkdtempSync(join(tmpdir(), "setchi-out-")); mkdirSync(join(d, "_next", "static"), { recursive: true }); writeFileSync(join(d, "_next", "static", "app.js"), js); return d; };
  it("fails when the export does not contain the configured Supabase host (built without the env)", () => {
    expect(checkBuiltBundle(mkOut("console.log('local only')"), "https://abc.supabase.co").ok).toBe(false);
  });
  it("passes when the host is baked in", () => {
    expect(checkBuiltBundle(mkOut("fetch('https://abc.supabase.co/rest/v1/')"), "https://abc.supabase.co").ok).toBe(true);
  });
  it("fails on a privileged-key marker in the export and on a missing URL / missing out dir", () => {
    expect(checkBuiltBundle(mkOut("https://abc.supabase.co service_role"), "https://abc.supabase.co").ok).toBe(false);
    expect(checkBuiltBundle(mkOut("https://abc.supabase.co sb_secret_" + "a".repeat(30)), "https://abc.supabase.co").ok).toBe(false);
    expect(checkBuiltBundle(mkOut("https://abc.supabase.co startsWith('sb_secret_')"), "https://abc.supabase.co").ok).toBe(true); // library prefix check is not a key
    expect(checkBuiltBundle(mkOut("x"), undefined).ok).toBe(false);
    expect(checkBuiltBundle(join(tmpdir(), "setchi-does-not-exist"), "https://abc.supabase.co").ok).toBe(false);
  });
  it("the CLI exits non-zero under --require and zero (warning) otherwise", () => {
    const out = mkOut("nothing");
    const env = { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" };
    expect(run("check-build-supabase.mjs", [out, "--require"], env).status).toBe(1);
    expect(run("check-build-supabase.mjs", [out], env).status).toBe(0);
  });
});

describe("the production workflow hard-requires Supabase (static checks of .github/workflows/deploy.yml)", () => {
  const wf = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
  const idx = (s: string) => wf.indexOf(s);
  it("sets REQUIRE_SUPABASE to the literal \"true\" and no longer reads it from an optional repository variable", () => {
    expect(wf).toContain('REQUIRE_SUPABASE: "true"');
    expect(wf).not.toMatch(/vars\.REQUIRE_SUPABASE/);
    expect(wf).toContain("check-public-env.mjs --require");
  });
  it("validates the environment BEFORE the build, and checks the built export before upload/deploy", () => {
    expect(idx("check-public-env.mjs --require")).toBeGreaterThan(0);
    expect(idx("check-public-env.mjs --require")).toBeLessThan(idx("run: npm run build"));
    expect(idx("check-build-supabase.mjs out --require")).toBeGreaterThan(idx("run: npm run build"));
    expect(idx("check-build-supabase.mjs out --require")).toBeLessThan(idx("actions/upload-pages-artifact"));
  });
  it("takes the URL from a repository variable and the anon key from a repository secret; no hardcoded credentials", () => {
    expect(wf).toContain("NEXT_PUBLIC_SUPABASE_URL: ${{ vars.NEXT_PUBLIC_SUPABASE_URL }}");
    expect(wf).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY: ${{ secrets.NEXT_PUBLIC_SUPABASE_ANON_KEY }}");
    expect(wf).not.toMatch(/supabase\.co/);
    expect(wf).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
    expect(wf).not.toMatch(/SERVICE_ROLE_KEY\s*:/i); // the guard step may mention the word; no privileged key is ever mapped into the job
  });
  it("the package.json build:production script chains the same guards", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts["build:production"]).toMatch(/check-public-env\.mjs --require.*next build.*check-build-supabase\.mjs out --require/);
    expect(pkg.scripts.build).toBe("next build"); // plain build (local / preview) is unchanged
  });
});
