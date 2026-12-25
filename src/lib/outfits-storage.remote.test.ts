// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE table (mock): verifies the store uses the database as the only source and never reports unconfirmed success.
const h = vi.hoisted(() => {
  const s = { rows: [] as { id: string; data: unknown }[], selectError: false, writeError: null as null | { code?: string; message: string }, deleteReturnsNothing: false };
  const client = {
    from: () => ({
      select: () => ({ order: () => ({ order: async () => (s.selectError ? { data: null, error: { message: "down" } } : { data: s.rows.map((r) => ({ ...r, sort_order: 0 })), error: null }) }) }),
      upsert: async (v: { id: string; data: unknown } | { id: string; data: unknown }[]) => {
        if (s.writeError) return { error: s.writeError };
        for (const r of Array.isArray(v) ? v : [v]) if (!s.rows.some((x) => x.id === r.id)) s.rows.push(r);
        for (const r of Array.isArray(v) ? [] : [v]) s.rows = s.rows.map((x) => (x.id === r.id ? r : x));
        return { error: null };
      },
      delete: () => ({ eq: (_c: string, id: string) => ({ select: async () => {
        if (s.writeError) return { data: null, error: s.writeError };
        const before = s.rows.length; if (!s.deleteReturnsNothing) s.rows = s.rows.filter((r) => r.id !== id);
        return { data: s.rows.length < before ? [{ id }] : [], error: null };
      } }) }),
    }),
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => h.client }));

import { deleteOutfitRemote, getOutfitsState, importBaseOutfitsRemote, loadOutfits, refreshOutfits, resetOutfitsStoreForTests, saveOutfitRemote } from "./outfits-storage";
import type { Outfit } from "@/types";

const o = (id: string): Outfit => ({ id, title: "t", titleFa: "عنوان", description: "", descriptionFa: "", style: [], occasion: [], colors: [], image: "https://x.test/a.jpg", items: [], estimatedPrice: 0, whyItWorks: "", whyItWorksFa: "", tags: [] }) as unknown as Outfit;

beforeEach(() => { localStorage.clear(); resetOutfitsStoreForTests(); h.s.rows = []; h.s.selectError = false; h.s.writeError = null; h.s.deleteReturnsNothing = false; });

describe("outfits store in Supabase mode (mock client)", () => {
  it("shows nothing (not seed data) until the database answered, and never touches localStorage", async () => {
    expect(loadOutfits()).toEqual([]);
    await refreshOutfits();
    expect(getOutfitsState().status).toBe("ready");
    expect(loadOutfits()).toEqual([]);
    expect(localStorage.getItem("setchi_outfits_v1")).toBeNull();
  });
  it("save persists and is read back from the database", async () => {
    const r = await saveOutfitRemote(o("o_1"));
    expect(r.ok).toBe(true);
    expect(loadOutfits().map((x) => x.id)).toEqual(["o_1"]);
  });
  it("a rejected write is a failure and changes nothing", async () => {
    h.s.writeError = { code: "42501", message: "new row violates row-level security policy" };
    const r = await saveOutfitRemote(o("o_2"));
    expect(r.ok).toBe(false);
    expect(loadOutfits()).toEqual([]);
  });
  it("a failed read is an error state, not an empty success", async () => {
    h.s.selectError = true;
    await refreshOutfits();
    expect(getOutfitsState().status).toBe("error");
  });
  it("delete fails when the database deleted nothing", async () => {
    await saveOutfitRemote(o("o_3"));
    h.s.deleteReturnsNothing = true;
    expect((await deleteOutfitRemote("o_3")).ok).toBe(false);
    h.s.deleteReturnsNothing = false;
    expect((await deleteOutfitRemote("o_3")).ok).toBe(true);
    expect(loadOutfits()).toEqual([]);
  });
  it("import inserts the bundled defaults into the database on request only", async () => {
    expect(loadOutfits()).toEqual([]);
    const r = await importBaseOutfitsRemote();
    expect(r.ok).toBe(true);
    expect(loadOutfits().length).toBeGreaterThan(0);
  });
});
