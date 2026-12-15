// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// ---- controllable fake Supabase (Auth + profiles) ----
const h = vi.hoisted(() => {
  type Listener = (event: string, session: unknown) => void;
  const state = {
    configured: true,
    session: null as null | { access_token: string; user: { id: string; email: string; user_metadata: Record<string, unknown> } },
    listeners: new Set<Listener>(),
    profileName: "پروفایل" as string | null,
    calls: [] as { fn: string; args: unknown }[],
    signUp: null as null | ((a: unknown) => unknown),
    signIn: null as null | ((a: unknown) => unknown),
    signOutThrows: false,
  };
  const emit = (event: string, session: unknown) => state.listeners.forEach((l) => l(event, session));
  const client = {
    auth: {
      signUp: async (a: unknown) => { state.calls.push({ fn: "signUp", args: a }); return state.signUp!(a); },
      signInWithPassword: async (a: unknown) => { state.calls.push({ fn: "signIn", args: a }); return state.signIn!(a); },
      signOut: async (a: unknown) => {
        state.calls.push({ fn: "signOut", args: a });
        if (state.signOutThrows) throw new TypeError("Failed to fetch");
        state.session = null; emit("SIGNED_OUT", null); return { error: null };
      },
      getSession: async () => ({ data: { session: state.session } }),
      getUser: async () => ({ data: { user: state.session?.user ?? null }, error: null }),
      onAuthStateChange: (cb: Listener) => { state.listeners.add(cb); return { data: { subscription: { unsubscribe: () => state.listeners.delete(cb) } } }; },
    },
    from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === "profiles" && state.profileName ? { display_name: state.profileName } : null, error: null }) }) }) }),
  };
  return { state, emit, client };
});

vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => h.state.configured,
  getSupabase: () => (h.state.configured ? h.client : null),
}));

import { currentCustomer, loginCustomer, logoutCustomer, registerCustomer, useCustomerSession, type CustomerSession } from "./customer-auth";
import { classifyAuthError, signUp as sbSignUp } from "./marketplace/auth";
import { loginUser, registerUser } from "./user-auth";

const user = { id: "00000000-0000-4000-8000-0000000000a1", email: "ali@example.com", user_metadata: { display_name: "علی" } };
const sess = { access_token: "t", user };
let root: Root; let el: HTMLElement;
let seen: { user: CustomerSession | null; ready: boolean };
function Probe() { const s = useCustomerSession(); seen = s; return null; }
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });

beforeEach(() => {
  localStorage.clear();
  h.state.configured = true; h.state.session = null; h.state.listeners.clear(); h.state.calls = []; h.state.profileName = "پروفایل"; h.state.signOutThrows = false;
  el = document.createElement("div"); root = createRoot(el);
});
afterEach(() => act(() => root.unmount()));

describe("registration (Supabase Auth)", () => {
  it("signs a new customer up with ONLY a display name in metadata — never a role — and signs in when a session comes back", async () => {
    h.state.signUp = () => ({ data: { user: { ...user, identities: [{}] }, session: sess }, error: null });
    h.state.session = sess;
    const r = await registerCustomer({ email: " Ali@Example.com ", password: "secret1", displayName: "علی" });
    expect(r).toMatchObject({ ok: true, session: { id: user.id, username: "ali@example.com", source: "supabase", displayName: "پروفایل" } });
    const args = h.state.calls[0].args as { email: string; options: { data: Record<string, unknown> } };
    expect(args.email).toBe("ali@example.com");
    expect(Object.keys(args.options.data)).toEqual(["display_name"]);
    expect(JSON.stringify(args)).not.toMatch(/role|admin|seller/i);
  });
  it("e-mail confirmation on: no session yet -> NOT logged in, user is told to confirm", async () => {
    h.state.signUp = () => ({ data: { user: { ...user, identities: [{}] }, session: null }, error: null });
    const r = await registerCustomer({ email: "ali@example.com", password: "secret1" });
    expect(r).toEqual({ ok: true, needsEmailConfirmation: true });
    expect(await currentCustomer()).toBeNull();
  });
  it("already registered (error code, and Supabase's obfuscated empty-identities response)", async () => {
    h.state.signUp = () => ({ data: { user: null, session: null }, error: { code: "user_already_exists", message: "User already registered", status: 422 } });
    expect(await registerCustomer({ email: "ali@example.com", password: "secret1" })).toMatchObject({ ok: false, kind: "already_registered" });
    h.state.signUp = () => ({ data: { user: { ...user, identities: [] }, session: null }, error: null });
    expect(await registerCustomer({ email: "ali@example.com", password: "secret1" })).toMatchObject({ ok: false, kind: "already_registered" });
  });
  it("validates e-mail and password before any request; maps weak password and network errors", async () => {
    expect(await registerCustomer({ email: "nope", password: "secret1" })).toMatchObject({ ok: false, kind: "validation" });
    expect(await registerCustomer({ email: "a@b.co", password: "123" })).toMatchObject({ ok: false, kind: "weak_password" });
    expect(h.state.calls).toHaveLength(0);
    h.state.signUp = () => ({ data: { user: null, session: null }, error: { code: "weak_password", message: "Password should be at least 8 characters", status: 422 } });
    expect(await registerCustomer({ email: "a@b.co", password: "secret1" })).toMatchObject({ ok: false, kind: "weak_password" });
    h.state.signUp = () => { throw new TypeError("Failed to fetch"); };
    expect(await registerCustomer({ email: "a@b.co", password: "secret1" })).toMatchObject({ ok: false, kind: "network" });
  });
});

describe("login (Supabase Auth)", () => {
  it("success returns a real session", async () => {
    h.state.signIn = () => { h.state.session = sess; return { data: { user, session: sess }, error: null }; };
    expect(await loginCustomer({ email: "ali@example.com", password: "secret1" })).toMatchObject({ ok: true, session: { id: user.id, source: "supabase" } });
    expect((await currentCustomer())?.id).toBe(user.id);
  });
  it.each([
    [{ code: "invalid_credentials", message: "Invalid login credentials", status: 400 }, "invalid_credentials", /رمز/],
    [{ code: "email_not_confirmed", message: "Email not confirmed", status: 400 }, "email_not_confirmed", /تأیید/],
    [{ code: "over_request_rate_limit", message: "rate", status: 429 }, "rate_limited", /تلاش/],
  ])("failure %#", async (err, kind, msg) => {
    h.state.signIn = () => ({ data: { user: null, session: null }, error: err });
    const r = await loginCustomer({ email: "ali@example.com", password: "bad" });
    expect(r).toMatchObject({ ok: false, kind });
    expect((r as { error: string }).error).toMatch(msg);
    expect(await currentCustomer()).toBeNull();
  });
  it("network failure is reported as a network problem, not as a wrong password", async () => {
    h.state.signIn = () => { throw new TypeError("Failed to fetch"); };
    expect(await loginCustomer({ email: "ali@example.com", password: "x" })).toMatchObject({ ok: false, kind: "network" });
  });
  it("classifyAuthError covers old servers (message only) and retryable fetch errors", () => {
    expect(classifyAuthError({ message: "Invalid login credentials" })).toBe("invalid_credentials");
    expect(classifyAuthError({ name: "AuthRetryableFetchError", message: "x", status: 0 })).toBe("network");
    expect(classifyAuthError({ message: "???" })).toBe("unknown");
  });
  it("signUp helper: obfuscated duplicate is an error", async () => {
    h.state.signUp = () => ({ data: { user: { ...user, identities: [] }, session: null }, error: null });
    await expect(sbSignUp("a@b.co", "secret1")).rejects.toMatchObject({ kind: "already_registered" });
  });
});

describe("logout", () => {
  it("clears the real session (local scope) and the hook follows", async () => {
    h.state.session = sess;
    act(() => root.render(createElement(Probe)));
    await flush();
    expect(seen.user?.id).toBe(user.id);
    await act(async () => { await logoutCustomer(); });
    await flush();
    expect(h.state.calls.find((c) => c.fn === "signOut")?.args).toEqual({ scope: "local" });
    expect(h.state.session).toBeNull();
    expect(seen.user).toBeNull();
  });
  it("a failing revoke request does not keep the user logged in locally (error swallowed)", async () => {
    h.state.signOutThrows = true;
    await expect(logoutCustomer()).resolves.toBeUndefined();
  });
});

describe("session state in components (Header uses this hook)", () => {
  it("follows sign-in and an expired/revoked session (onAuthStateChange)", async () => {
    act(() => root.render(createElement(Probe)));
    await flush();
    expect(seen).toMatchObject({ user: null, ready: true });
    h.state.session = sess;
    act(() => h.emit("SIGNED_IN", sess));
    await flush();
    expect(seen.user).toMatchObject({ id: user.id, displayName: "پروفایل", source: "supabase" });
    h.state.session = null;
    act(() => h.emit("SIGNED_OUT", null)); // refresh token expired / revoked
    await flush();
    expect(seen.user).toBeNull();
  });
  it("display name comes from profiles, falling back to metadata then e-mail", async () => {
    h.state.session = sess; h.state.profileName = null;
    expect((await currentCustomer())?.displayName).toBe("علی");
    h.state.session = { ...sess, user: { ...user, user_metadata: {} } };
    expect((await currentCustomer())?.displayName).toBe("ali@example.com");
  });
  it("unsubscribes on unmount", async () => {
    act(() => root.render(createElement(Probe)));
    await flush();
    expect(h.state.listeners.size).toBe(1);
    act(() => root.unmount());
    expect(h.state.listeners.size).toBe(0);
    root = createRoot(el); // for afterEach
  });
});

describe("a local (demo) session is NOT a Supabase session", () => {
  it("with Supabase configured, a valid-looking localStorage demo session/account is ignored everywhere", async () => {
    h.state.configured = false;
    await registerUser("localuser", "secret1", "Local");
    expect(localStorage.getItem("setchi_user_session_v1")).toBeTruthy();
    h.state.configured = true;
    expect(await currentCustomer()).toBeNull();
    act(() => root.render(createElement(Probe)));
    await flush();
    expect(seen).toMatchObject({ user: null, ready: true });
    // and the old demo account/password does not log in to the real backend
    h.state.signIn = () => ({ data: { user: null, session: null }, error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 } });
    expect(await loginCustomer({ email: "localuser@example.com", password: "secret1" })).toMatchObject({ ok: false });
    expect(h.state.calls.every((c) => c.fn !== "signUp")).toBe(true); // nothing was migrated/re-registered automatically
  });
  it("a forged demo session can not impersonate a seller/admin either: sessions carry no role at all", async () => {
    localStorage.setItem("setchi_user_session_v1", JSON.stringify({ username: "admin", displayName: "Admin", role: "admin" }));
    expect(await currentCustomer()).toBeNull();
  });
});

describe("demo mode (Supabase not configured)", () => {
  it("keeps the local demo accounts working and never touches Supabase", async () => {
    h.state.configured = false;
    expect((await registerCustomer({ username: "demo1", password: "secret1", displayName: "D" })).ok).toBe(true);
    await logoutCustomer();
    expect(await currentCustomer()).toBeNull();
    expect((await loginCustomer({ username: "demo1", password: "secret1" })).ok).toBe(true);
    expect(await currentCustomer()).toMatchObject({ username: "demo1", source: "local" });
    expect((await loginCustomer({ username: "demo1", password: "wrong" })).ok).toBe(false);
    expect(h.state.calls).toHaveLength(0);
    expect((await loginUser("demo1", "secret1")).ok).toBe(true);
  });
});
