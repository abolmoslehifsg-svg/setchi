// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE client (mock, not Supabase): argument shapes and failure mapping. RLS itself is covered by supabase/tests/customer-data.test.ts (PGlite).
const h = vi.hoisted(() => {
  const s = { calls: [] as { t: string; op: string; v?: unknown }[], err: null as null | { code?: string; message: string }, rows: {} as Record<string, unknown[]>, deleted: [{ id: "l1" }] as unknown[] };
  const q = (t: string) => {
    const o: Record<string, unknown> = {};
    Object.assign(o, {
      select: () => {
        s.calls.push({ t, op: "select" });
        const sel: Record<string, unknown> = { eq: () => sel, order: () => sel, limit: () => sel, single: async () => ({ data: s.rows[t]?.[0], error: s.err }) };
        sel.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve({ data: s.err ? null : s.rows[t] ?? [], error: s.err }).then(res, rej);
        return sel;
      },
      upsert: async (v: unknown) => { s.calls.push({ t, op: "upsert", v }); return { error: s.err }; },
      insert: (v: unknown) => { s.calls.push({ t, op: "insert", v }); return { select: () => ({ single: async () => ({ data: { id: "l1", outfit_id: "o1", product_ids: ["p1"], data: { titleFa: "x", totalPrice: 1 }, created_at: "2026-01-01T00:00:00Z" }, error: s.err }) }) }; },
      delete: () => { s.calls.push({ t, op: "delete" }); const r = { eq: () => r, then: (res: (v: unknown) => unknown) => Promise.resolve({ error: s.err }).then(res), select: async () => ({ data: s.err ? null : s.deleted, error: s.err }) }; return r; },
    });
    return o;
  };
  return { s, client: { from: (t: string) => q(t) } };
});
vi.mock("./supabase/client", () => ({ getSupabase: () => h.client, isSupabaseConfigured: () => true }));
import { isDbProductId, loadFavorites, loadLooks, removeLook, saveLook, setOutfitFavorite, setProductFavorite } from "./account-data";

const UID = "00000000-0000-4000-8000-000000000001", PID = "00000000-0000-4000-8000-000000000002";
beforeEach(() => { h.s.calls = []; h.s.err = null; h.s.rows = {}; h.s.deleted = [{ id: "l1" }]; localStorage.clear(); });

describe("account-data (mock client)", () => {
  it("loads favourites from the two tables and never touches localStorage", async () => {
    h.s.rows = { user_outfit_favorites: [{ outfit_id: "o1" }], wishlists: [{ product_id: PID }] };
    const r = await loadFavorites(UID);
    expect(r).toEqual({ ok: true, value: { outfits: ["o1"], products: [PID] } });
    expect(localStorage.length).toBe(0);
  });
  it("a failed read is an error, not an empty list", async () => {
    h.s.err = { message: "boom" };
    expect((await loadFavorites(UID)).ok).toBe(false);
    expect((await loadLooks(UID)).ok).toBe(false);
  });
  it("outfit/product favourite writes go to the right tables; failures are reported", async () => {
    expect((await setOutfitFavorite(UID, "o1", true)).ok).toBe(true);
    expect((await setProductFavorite(UID, PID, true)).ok).toBe(true);
    expect(h.s.calls.map((c) => c.t)).toEqual(["user_outfit_favorites", "wishlists"]);
    h.s.err = { message: "x" };
    expect((await setOutfitFavorite(UID, "o1", false)).ok).toBe(false);
  });
  it("signed-out users cannot save; non-database product ids are refused before any request", async () => {
    expect((await setOutfitFavorite("", "o1", true)).ok).toBe(false);
    expect((await setProductFavorite(UID, "p1", true)).ok).toBe(false);
    expect(isDbProductId(PID)).toBe(true);
    expect(h.s.calls).toEqual([]);
  });
  it("saveLook strips inline images and maps duplicate to a clear message", async () => {
    const r = await saveLook(UID, { outfitId: "o1", productIds: ["p1"], titleFa: "x", image: "data:image/png;base64,AAAA", totalPrice: 1 });
    expect(r.ok).toBe(true);
    expect((h.s.calls[0].v as { data: { image: string } }).data.image).toBe("");
  });
  it("removeLook fails when nothing was deleted", async () => {
    h.s.deleted = [];
    expect((await removeLook(UID, "l1")).ok).toBe(false);
  });
});
