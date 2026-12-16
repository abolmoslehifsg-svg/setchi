// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addAdmin, adminAuthMode, checkAdminCredentials, getAdminSession, localOwnerProvisioned, loginAdmin, removeAdmin, setAdminSession, setOwnerPassword,
} from "./admin-auth";
import { ADMIN_CONFIG } from "./admin-config";
import { hashPassword, isHashed, verifyPassword } from "./auth/password";

// Local demo mode (no Supabase env): browser-only credentials. NOT a security boundary — these tests only prove the login is consistent.
const OWNER = ADMIN_CONFIG.ownerUsername;
const setRaw = (v: unknown) => localStorage.setItem(ADMIN_CONFIG.ownerPasswordKey, JSON.stringify(v));
const stored = () => JSON.parse(localStorage.getItem(ADMIN_CONFIG.ownerPasswordKey) ?? "null");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllEnvs();
});

describe("admin login (local demo mode)", () => {
  it("is in local mode when Supabase is not configured", () => {
    expect(adminAuthMode()).toBe("local");
  });

  it("with no password provisioned in this browser, every attempt is refused with the generic error (no default password)", async () => {
    expect(localOwnerProvisioned()).toBe(false);
    for (const pw of ["", "admin", "password", "123456"]) expect(await loginAdmin(OWNER, pw)).toMatchObject({ ok: false });
    expect(await loginAdmin(OWNER, "x")).toEqual({ ok: false, reason: "invalid" });
  });

  it("the documented console snippet (plaintext JSON string) works and is upgraded to a salted hash on first login", async () => {
    setRaw("My-Strong-Pass1");
    expect(localOwnerProvisioned()).toBe(true);
    const r = await loginAdmin(OWNER, "My-Strong-Pass1");
    expect(r).toMatchObject({ ok: true, session: { username: OWNER.toLowerCase(), role: "owner" } });
    expect(isHashed(stored())).toBe(true);
    expect(JSON.stringify(stored())).not.toContain("My-Strong-Pass1");
    expect(await loginAdmin(OWNER, "My-Strong-Pass1")).toMatchObject({ ok: true }); // hash verifies afterwards
    expect(await loginAdmin(OWNER, "wrong")).toEqual({ ok: false, reason: "invalid" });
  });

  it("user name is case-insensitive and tolerates spaces and a leading @; the password is case-sensitive", async () => {
    await setOwnerPassword("Abcdef1");
    expect(await loginAdmin(`  @${OWNER.toUpperCase()} `, "Abcdef1")).toMatchObject({ ok: true });
    expect(await loginAdmin(OWNER, "abcdef1")).toEqual({ ok: false, reason: "invalid" });
  });

  it("hash and verify use the same format; passwords are stored exactly as typed (no silent trimming on set)", async () => {
    await setOwnerPassword(" spaced pass ");
    expect(isHashed(stored())).toBe(true);
    expect(await verifyPassword(" spaced pass ", stored())).toBe(true);
    expect(await loginAdmin(OWNER, " spaced pass ")).toMatchObject({ ok: true });
  });

  it("a trailing space added by a mobile keyboard still logs in; so does a legacy hash that was stored trimmed", async () => {
    await setOwnerPassword("Mobile-Pass9");
    expect(await loginAdmin(OWNER, "Mobile-Pass9 ")).toMatchObject({ ok: true });
    setRaw(await hashPassword("Legacy-Trimmed1")); // older versions trimmed before hashing
    expect(await loginAdmin(OWNER, " Legacy-Trimmed1 ")).toMatchObject({ ok: true });
  });

  it("malformed / missing / hostile stored credentials never throw and never log in", async () => {
    const bad: unknown[] = [123, true, [], {}, "", "pbkdf2$", "pbkdf2$abc$x$y", "pbkdf2$150000$!!$!!", "pbkdf2$1$AAAA$AAAA", "pbkdf2$999999999999$AAAA$AAAA", "pbkdf2$150000$AAAA", "$$$"];
    for (const v of bad) {
      setRaw(v);
      const t0 = Date.now();
      expect(await loginAdmin(OWNER, "anything-long")).toEqual({ ok: false, reason: "invalid" });
      expect(Date.now() - t0).toBeLessThan(2000); // a tampered iteration count must not hang the tab
    }
    localStorage.setItem(ADMIN_CONFIG.ownerPasswordKey, "{not json");
    expect(await loginAdmin(OWNER, "anything-long")).toEqual({ ok: false, reason: "invalid" });
    localStorage.setItem(ADMIN_CONFIG.adminsKey, "[null, 5, {\"username\":\"x\"}, {\"username\":\"y\",\"role\":\"admin\",\"password\":7}]");
    expect(await loginAdmin("y", "anything-long")).toEqual({ ok: false, reason: "invalid" });
  });

  it("empty fields are reported as such; wrong user and wrong password give the SAME generic error", async () => {
    await setOwnerPassword("Abcdef1");
    expect(await loginAdmin("", "x")).toEqual({ ok: false, reason: "empty" });
    expect(await loginAdmin(OWNER, "")).toEqual({ ok: false, reason: "empty" });
    expect(await loginAdmin("nobody", "Abcdef1")).toEqual(await loginAdmin(OWNER, "nope"));
  });

  it("plaintext legacy values are refused once NEXT_PUBLIC_ALLOW_LEGACY_PLAINTEXT=false", async () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_LEGACY_PLAINTEXT", "false");
    setRaw("Plain-Legacy1");
    expect(await loginAdmin(OWNER, "Plain-Legacy1")).toEqual({ ok: false, reason: "invalid" });
  });

  it("additional admins: add, login, password stored hashed, removal logs their session out", async () => {
    expect(await addAdmin("Sara", "sara-pass1")).toEqual({ ok: true });
    expect(await loginAdmin("sara", "sara-pass1")).toMatchObject({ ok: true, session: { role: "admin" } });
    expect((JSON.parse(localStorage.getItem(ADMIN_CONFIG.adminsKey)!) as { password: string }[])[0].password).toMatch(/^pbkdf2\$/);
    setAdminSession({ username: "sara", role: "admin" });
    expect(getAdminSession()?.username).toBe("sara");
    removeAdmin("sara");
    expect(getAdminSession()).toBeNull();
    expect(await addAdmin(OWNER, "whatever1")).toMatchObject({ ok: false });
    expect(await addAdmin("x", "12345")).toMatchObject({ ok: false }); // too short
  });

  it("the legacy checkAdminCredentials wrapper behaves the same", async () => {
    await setOwnerPassword("Abcdef1");
    expect(await checkAdminCredentials(OWNER, "Abcdef1")).toMatchObject({ role: "owner" });
    expect(await checkAdminCredentials(OWNER, "x")).toBeNull();
  });
});
