// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// MOCKS (not Supabase): saved looks in database mode come only from the account; success only after the database answered.
const h = vi.hoisted(() => ({ me: { id: "u1", username: "a", displayName: "a", source: "supabase" } as null | { id: string }, load: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => null }));
vi.mock("@/lib/customer-auth", () => ({ currentCustomer: async () => h.me }));
vi.mock("@/lib/account-data", () => ({ loadLooks: h.load, saveLook: h.save, removeLook: h.remove }));
import { getLooksStatus, loadSavedLooks, refreshSavedLooks, removeSavedLookRemote, resetLooksCacheForTests, toggleSaveLookRemote } from "./collections";
import type { Outfit } from "@/types";

const outfit = { id: "o1", titleFa: "x", image: "https://x.test/a.jpg" } as unknown as Outfit;
const look = { id: "l1", outfitId: "o1", titleFa: "x", image: "", productIds: ["p1"], totalPrice: 1, savedAt: 1 };
beforeEach(() => { localStorage.clear(); resetLooksCacheForTests(); h.me = { id: "u1" }; h.load.mockReset(); h.save.mockReset(); h.remove.mockReset(); });

describe("saved looks in Supabase mode (mock)", () => {
  it("reads from the account and never from localStorage", async () => {
    localStorage.setItem("setchi_user_collections_v1", JSON.stringify([{ ...look, id: "old" }]));
    h.load.mockResolvedValue({ ok: true, value: [look] });
    await refreshSavedLooks();
    expect(loadSavedLooks().map((l) => l.id)).toEqual(["l1"]);
  });
  it("signed out: empty list, no query", async () => {
    h.me = null;
    await refreshSavedLooks();
    expect(loadSavedLooks()).toEqual([]);
    expect(h.load).not.toHaveBeenCalled();
  });
  it("toggle = save then re-read; failure is reported and nothing changes", async () => {
    h.load.mockResolvedValueOnce({ ok: true, value: [] }).mockResolvedValueOnce({ ok: true, value: [look] });
    await refreshSavedLooks();
    h.save.mockResolvedValue({ ok: true, value: look });
    const r = await toggleSaveLookRemote({ outfit, productIds: ["p1"], totalPrice: 1 });
    expect(r).toMatchObject({ ok: true, saved: true });
    h.remove.mockResolvedValue({ ok: false, error: "حذف انجام نشد." });
    const r2 = await removeSavedLookRemote("l1");
    expect(r2).toEqual({ ok: false, error: "حذف انجام نشد." });
    expect(loadSavedLooks().length).toBe(1);
  });
  it("a failed read is an error state, not an empty success", async () => {
    h.load.mockResolvedValue({ ok: false, error: "x" });
    await refreshSavedLooks();
    expect(getLooksStatus()).toBe("error");
  });
  it("anonymous toggle asks to sign in", async () => {
    h.me = null;
    expect((await toggleSaveLookRemote({ outfit, productIds: [], totalPrice: 0 })).ok).toBe(false);
  });
});
