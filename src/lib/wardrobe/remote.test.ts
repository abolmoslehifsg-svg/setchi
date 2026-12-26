// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE client (mock, not Supabase): call order, rollback and failure mapping. Ownership/RLS/private-bucket policies are covered by supabase/tests/commerce-admin.test.ts (PGlite).
const h = vi.hoisted(() => {
  const s = { log: [] as string[], uploadErr: null as null | { message: string }, insertErr: null as null | { message: string }, rows: [] as unknown[] };
  const client = {
    storage: { from: (b: string) => ({
      upload: async (p: string) => { s.log.push(`upload:${b}:${p}`); return { error: s.uploadErr }; },
      remove: async (p: string[]) => { s.log.push(`remove:${p.join(",")}`); return { error: null }; },
      createSignedUrls: async (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}` })), error: null }),
    }) },
    from: (t: string) => ({
      insert: (v: Record<string, unknown>) => ({ select: () => ({ single: async () => { s.log.push(`insert:${t}`); return s.insertErr ? { data: null, error: s.insertErr } : { data: { ...v, created_at: "2026-01-01T00:00:00Z" }, error: null }; } }) }),
      select: () => { const q: Record<string, unknown> = { eq: () => q, order: () => q, maybeSingle: async () => ({ data: null, error: null }) }; q.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: s.rows, error: null }).then(r); return q; },
    }),
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ getSupabase: () => h.client, isSupabaseConfigured: () => true }));
import { addRemoteItem, dataUrlToBlob, loadRemoteWardrobe } from "./remote";

const UID = "00000000-0000-4000-8000-000000000001", IID = "00000000-0000-4000-8000-0000000000aa";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const base = { name: "تی‌شرت", category: "tshirt" as const, mainColor: "black", secondaryColors: [], pattern: "solid" as const, style: "casual" as const, season: "all" as const, fit: "regular" as const };
beforeEach(() => { h.s.log = []; h.s.uploadErr = null; h.s.insertErr = null; h.s.rows = []; localStorage.clear(); });

describe("wardrobe remote (mock client)", () => {
  it("only accepts jpeg/png/webp data URLs", () => {
    expect(dataUrlToBlob(PNG)?.ext).toBe("png");
    expect(dataUrlToBlob("data:image/svg+xml;base64,AAAA")).toBeNull();
    expect(dataUrlToBlob("https://x/y.png")).toBeNull();
  });
  it("uploads to <uid>/<id>.<ext> in the private bucket, then inserts", async () => {
    const r = await addRemoteItem(UID, IID, PNG, base);
    expect(r.ok).toBe(true);
    expect(h.s.log).toEqual([`upload:wardrobe-photos:${UID}/${IID}.png`, "insert:wardrobe_items"]);
    expect(localStorage.length).toBe(0);
  });
  it("removes the uploaded object when the insert fails, and reports the error", async () => {
    h.s.insertErr = { message: "denied" };
    const r = await addRemoteItem(UID, IID, PNG, base);
    expect(r).toEqual({ ok: false, error: "denied" });
    expect(h.s.log).toContain(`remove:${UID}/${IID}.png`);
  });
  it("an upload failure never inserts a row", async () => {
    h.s.uploadErr = { message: "quota" };
    expect((await addRemoteItem(UID, IID, PNG, base)).ok).toBe(false);
    expect(h.s.log.some((l) => l.startsWith("insert"))).toBe(false);
  });
  it("loads rows with signed URLs", async () => {
    h.s.rows = [{ id: IID, image_url: `${UID}/${IID}.png`, name: "a", category: "tshirt", main_color: "black", style: "casual", season: "all", fit: "regular", meta: { favorite: true }, created_at: "2026-01-01T00:00:00Z" }];
    const r = await loadRemoteWardrobe(UID);
    expect(r.ok && r.value.items[0].imageData).toBe(`https://signed/${UID}/${IID}.png`);
    expect(r.ok && r.value.items[0].favorite).toBe(true);
  });
});
