// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// MOCKS (not Supabase): the provider must take favourites from the account, confirm writes before changing state, and keep browser storage out of it.
const h = vi.hoisted(() => ({
  user: null as null | { id: string; username: string; displayName: string; source: "supabase" },
  load: vi.fn(), setO: vi.fn(), setP: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => null }));
vi.mock("@/lib/customer-auth", () => ({ useCustomerSession: () => ({ user: h.user, ready: true, refresh: () => {} }) }));
vi.mock("@/lib/account-data", () => ({ loadFavorites: h.load, setOutfitFavorite: h.setO, setProductFavorite: h.setP }));
import { FavoritesProvider, useFavorites } from "./FavoritesContext";

let api: ReturnType<typeof useFavorites>;
const Probe = () => { api = useFavorites(); return null; };
let root: Root, el: HTMLElement;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const mount = async () => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(createElement(FavoritesProvider, null, createElement(Probe))); }); await tick(); };
beforeEach(() => { localStorage.clear(); localStorage.setItem("setchi_favorites", JSON.stringify(["old-local"])); h.load.mockReset(); h.setO.mockReset(); h.setP.mockReset(); h.user = { id: "u1", username: "a@b.c", displayName: "A", source: "supabase" }; });
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("FavoritesProvider in Supabase mode (mock)", () => {
  it("shows the account's favourites, ignoring any old browser-local list", async () => {
    h.load.mockResolvedValue({ ok: true, value: { outfits: ["o1"], products: ["p1"] } });
    await mount();
    expect(api.favorites).toEqual(["o1"]);
    expect(api.isFavorite("old-local")).toBe(false);
  });
  it("a toggle changes state only after the database confirmed it", async () => {
    h.load.mockResolvedValue({ ok: true, value: { outfits: [], products: [] } });
    h.setO.mockResolvedValue({ ok: true, value: true });
    await mount();
    await act(async () => { api.toggleFavorite("o2"); });
    await tick();
    expect(h.setO).toHaveBeenCalledWith("u1", "o2", true);
    expect(api.favorites).toEqual(["o2"]);
  });
  it("a refused write leaves state unchanged and shows an alert", async () => {
    h.load.mockResolvedValue({ ok: true, value: { outfits: [], products: [] } });
    h.setO.mockResolvedValue({ ok: false, error: "ذخیره انجام نشد." });
    await mount();
    await act(async () => { api.toggleFavorite("o2"); });
    await tick();
    expect(api.favorites).toEqual([]);
    expect(el.ownerDocument.body.textContent).toContain("ذخیره انجام نشد.");
  });
  it("signed out: nothing is stored and the visitor is told to sign in", async () => {
    h.user = null;
    h.setO.mockResolvedValue({ ok: false, error: "برای ذخیرهٔ علاقه‌مندی‌ها وارد حساب شو." });
    await mount();
    expect(api.favorites).toEqual([]);
    await act(async () => { api.toggleFavorite("o2"); });
    await tick();
    expect(h.setO).toHaveBeenCalledWith("", "o2", true);
    expect(api.favorites).toEqual([]);
    expect(localStorage.getItem("setchi_favorites")).toBe(JSON.stringify(["old-local"])); // untouched, never read or written
  });
});
