// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// A FAKE Supabase client (not a real project): proves the admin gate decides from the server-side role, never from browser storage.
const h = vi.hoisted(() => {
  const s = {
    session: null as null | { user: { id: string; email: string } },
    role: "customer" as string | null,
    signInError: null as null | { message: string; status?: number; name?: string },
    signInThrows: false,
    calls: [] as string[],
  };
  const client = {
    auth: {
      signInWithPassword: async () => {
        s.calls.push("signIn");
        if (s.signInThrows) throw new TypeError("Failed to fetch");
        if (s.signInError) return { data: {}, error: s.signInError };
        s.session = { user: { id: "u1", email: "boss@example.com" } };
        return { data: { session: s.session, user: s.session.user }, error: null };
      },
      signOut: async () => { s.calls.push("signOut"); s.session = null; return { error: null }; },
      getSession: async () => ({ data: { session: s.session } }),
      getUser: async () => ({ data: { user: s.session?.user ?? null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: s.role ? { id: "u1", role: s.role } : null, error: null }) }) }) }),
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => h.client }));

import { adminAuthMode, clearAdminSession, getAdminSession, loginAdmin, refreshAdminSession, setAdminSession } from "./admin-auth";
import { ADMIN_CONFIG } from "./admin-config";

beforeEach(async () => {
  localStorage.clear(); sessionStorage.clear();
  h.s.session = null; h.s.role = "customer"; h.s.signInError = null; h.s.signInThrows = false; h.s.calls = [];
  clearAdminSession(); await Promise.resolve();
  h.s.calls = [];
});

describe("admin login (Supabase mode, fake client)", () => {
  it("is in supabase mode", () => expect(adminAuthMode()).toBe("supabase"));

  it("admits a user whose profiles.role is admin / super_admin", async () => {
    h.s.role = "admin";
    expect(await loginAdmin("boss@example.com", "pw-123456")).toMatchObject({ ok: true, session: { username: "boss@example.com", role: "admin" } });
    expect(getAdminSession()?.role).toBe("admin");
    h.s.role = "super_admin";
    expect((await refreshAdminSession())?.role).toBe("owner");
  });

  it("rejects a valid customer/seller account with the generic error and signs it out again", async () => {
    for (const role of ["customer", "seller", null]) {
      h.s.role = role; h.s.calls = [];
      expect(await loginAdmin("boss@example.com", "pw-123456")).toEqual({ ok: false, reason: "invalid" });
      expect(h.s.calls).toContain("signOut");
      expect(getAdminSession()).toBeNull();
    }
  });

  it("wrong password → generic invalid; network → network; empty → empty (no request)", async () => {
    h.s.signInError = { message: "Invalid login credentials", status: 400, name: "AuthApiError" };
    expect(await loginAdmin("a@b.co", "x")).toEqual({ ok: false, reason: "invalid" });
    h.s.signInError = null; h.s.signInThrows = true;
    expect(await loginAdmin("a@b.co", "x")).toEqual({ ok: false, reason: "network" });
    h.s.calls = [];
    expect(await loginAdmin("", "x")).toEqual({ ok: false, reason: "empty" });
    expect(h.s.calls).toEqual([]);
  });

  it("browser storage grants nothing: forged demo sessions / owner password / admin lists are ignored", async () => {
    sessionStorage.setItem(ADMIN_CONFIG.sessionKey, JSON.stringify({ username: ADMIN_CONFIG.ownerUsername, role: "owner" }));
    localStorage.setItem(ADMIN_CONFIG.adminsKey, JSON.stringify([{ username: "evil", password: "x", role: "admin", createdAt: 1 }]));
    localStorage.setItem(ADMIN_CONFIG.ownerPasswordKey, JSON.stringify("plain"));
    expect(getAdminSession()).toBeNull();
    expect(await refreshAdminSession()).toBeNull(); // no Supabase session at all
    h.s.session = { user: { id: "u1", email: "c@c.co" } }; h.s.role = "customer";
    expect(await refreshAdminSession()).toBeNull(); // a real session but not an admin
    expect(await loginAdmin(ADMIN_CONFIG.ownerUsername, "plain")).toEqual({ ok: false, reason: "invalid" });
  });

  it("setAdminSession never writes to browser storage in Supabase mode; logout signs out of Supabase", async () => {
    setAdminSession({ username: "x", role: "owner" });
    expect(sessionStorage.getItem(ADMIN_CONFIG.sessionKey)).toBeNull();
    expect(getAdminSession()).toBeNull();
    h.s.role = "admin"; await loginAdmin("boss@example.com", "pw-123456");
    h.s.calls = [];
    clearAdminSession();
    await Promise.resolve();
    expect(h.s.calls).toContain("signOut");
    expect(getAdminSession()).toBeNull();
  });

  it("no stored session ⇒ no network request (AdminBar runs on every public page)", async () => {
    h.s.calls = [];
    expect(await refreshAdminSession()).toBeNull();
    expect(h.s.calls).toEqual([]);
  });
});
