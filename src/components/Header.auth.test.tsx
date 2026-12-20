// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => {
  type L = (e: string, s: unknown) => void;
  const s = { session: null as unknown, listeners: new Set<L>() };
  const emit = (e: string, x: unknown) => s.listeners.forEach((l) => l(e, x));
  const client = {
    auth: {
      getSession: async () => ({ data: { session: s.session } }),
      signOut: async () => { s.session = null; emit("SIGNED_OUT", null); return { error: null }; },
      onAuthStateChange: (cb: L) => { s.listeners.add(cb); return { data: { subscription: { unsubscribe: () => s.listeners.delete(cb) } } }; },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: "علی" }, error: null }) }) }) }),
  };
  return { s, emit, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => h.client }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown } & Record<string, unknown>) => createElement("a", { href: p.href }, p.children as never) }));

import { Header } from "./Header";
import { CartProvider } from "@/context/CartContext";
import { FavoritesProvider } from "@/context/FavoritesContext";

let root: Root; let el: HTMLElement;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
beforeEach(() => {
  localStorage.clear(); h.s.session = null; h.s.listeners.clear();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(createElement(CartProvider, null, createElement(FavoritesProvider, null, createElement(Header)))));
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("Header login state comes from the real Supabase session", () => {
  it("shows login when signed out, the profile name + logout after sign-in, and login again after logout/expiry", async () => {
    await flush();
    expect(el.textContent).toContain("ورود");
    expect(el.textContent).not.toContain("خروج");
    h.s.session = { access_token: "t", user: { id: "u1", email: "ali@example.com", user_metadata: {} } };
    act(() => h.emit("SIGNED_IN", h.s.session));
    await flush();
    expect(el.textContent).toContain("علی");
    const logout = [...el.querySelectorAll("button")].find((b) => b.textContent === "خروج")!;
    expect(logout).toBeTruthy();
    await act(async () => { logout.click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(h.s.session).not.toBeNull(); // one tap only opens the confirmation
    const yes = [...document.body.querySelectorAll("button")].find((b) => b.textContent === "بله، خارج شو")!;
    await act(async () => { yes.click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(h.s.session).toBeNull(); // the real session was cleared
    expect(el.textContent).not.toContain("علی");
    expect(el.textContent).toContain("ورود");
  });
  it("an expired session (SIGNED_OUT from the token refresh) logs the header out without any click", async () => {
    h.s.session = { access_token: "t", user: { id: "u1", email: "ali@example.com", user_metadata: {} } };
    act(() => root.unmount()); root = createRoot(el);
    act(() => root.render(createElement(CartProvider, null, createElement(FavoritesProvider, null, createElement(Header)))));
    await flush();
    expect(el.textContent).toContain("علی");
    h.s.session = null;
    act(() => h.emit("SIGNED_OUT", null));
    await flush();
    expect(el.textContent).not.toContain("علی");
  });
  it("a forged local demo session does not show the user as logged in", async () => {
    localStorage.setItem("setchi_user_session_v1", JSON.stringify({ username: "fake", displayName: "Fake" }));
    act(() => root.unmount()); root = createRoot(el);
    act(() => root.render(createElement(CartProvider, null, createElement(FavoritesProvider, null, createElement(Header)))));
    await flush();
    expect(el.textContent).not.toContain("Fake");
    expect(el.textContent).toContain("ورود");
  });
});
