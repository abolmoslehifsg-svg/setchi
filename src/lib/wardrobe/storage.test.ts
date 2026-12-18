// @vitest-environment jsdom
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WardrobeItem } from "./types";

const item = (id: string, name = id): WardrobeItem => ({ id, name } as unknown as WardrobeItem);
const LS = "setchi_wardrobe_items_v1";

async function fresh() {
  vi.resetModules();
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  return import("./storage");
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("wardrobe storage (IndexedDB + localStorage fallback)", () => {
  it("round-trips through IndexedDB and leaves no stale localStorage copy", async () => {
    const s = await fresh();
    expect(await s.saveItemsAsync([item("a"), item("b")])).toEqual({ ok: true });
    expect(localStorage.getItem(LS)).toBeNull();
  });

  it("persists across a reload (same IndexedDB, new module state)", async () => {
    const s = await fresh();
    await s.saveItemsAsync([item("a")]);
    vi.resetModules();
    const s2 = await import("./storage"); // same indexedDB instance
    expect((await s2.loadItemsAsync()).map((i) => i.id)).toEqual(["a"]);
  });

  it("IndexedDB failure: data is kept in localStorage and loaded back (and migrated once IDB works)", async () => {
    const s = await fresh();
    const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("IDB unavailable");
    });
    expect(await s.saveItemsAsync([item("x")])).toEqual({ ok: true });
    expect(JSON.parse(localStorage.getItem(LS)!)).toHaveLength(1);
    open.mockRestore();
    vi.resetModules();
    const s2 = await import("./storage");
    expect((await s2.loadItemsAsync()).map((i) => i.id)).toEqual(["x"]);
    expect(localStorage.getItem(LS)).toBeNull(); // migrated into IndexedDB, copy removed
  });

  it("a newer localStorage copy is never overwritten by an older IndexedDB record", async () => {
    const s = await fresh();
    await s.saveItemsAsync([item("old")]);
    localStorage.setItem(LS, JSON.stringify([item("old"), item("new")])); // written while IDB was failing
    vi.resetModules();
    const s2 = await import("./storage");
    expect((await s2.loadItemsAsync()).map((i) => i.id)).toEqual(["old", "new"]);
    vi.resetModules();
    const s3 = await import("./storage");
    expect((await s3.loadItemsAsync()).map((i) => i.id)).toEqual(["old", "new"]); // now stored in IDB
  });

  it("both stores failing reports an error instead of claiming success", async () => {
    const s = await fresh();
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("IDB unavailable");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const r = await s.saveItemsAsync([item("z")]);
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });

  it("corrupted records: non-array IDB value, junk entries and invalid JSON do not crash", async () => {
    const s = await fresh();
    // junk entries mixed with good ones are dropped
    await s.saveItemsAsync([item("good"), null, 5, { name: "no id" }, item("good2")] as unknown as WardrobeItem[]);
    vi.resetModules();
    const s2 = await import("./storage");
    expect((await s2.loadItemsAsync()).map((i) => i.id)).toEqual(["good", "good2"]);
    // invalid JSON in localStorage
    localStorage.setItem(LS, "{not json");
    vi.resetModules();
    const s3 = await import("./storage");
    expect(Array.isArray(await s3.loadItemsAsync())).toBe(true);
    // non-array JSON
    localStorage.setItem(LS, JSON.stringify({ a: 1 }));
    vi.resetModules();
    const s4 = await import("./storage");
    expect(Array.isArray(await s4.loadItemsAsync())).toBe(true);
  });

  it("a transaction that ABORTS after put() succeeded is not reported as saved: localStorage backup is written and kept", async () => {
    const s = await fresh();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
      const r = put.apply(this, a);
      queueMicrotask(() => this.transaction.abort()); // request succeeded, commit never happens
      return r;
    });
    expect(await s.saveItemsAsync([item("kept")])).toEqual({ ok: true }); // ok only because the fallback copy was stored
    expect(JSON.parse(localStorage.getItem(LS)!).map((i: { id: string }) => i.id)).toEqual(["kept"]);
    vi.restoreAllMocks();
    vi.resetModules();
    const s2 = await import("./storage");
    expect((await s2.loadItemsAsync()).map((i) => i.id)).toEqual(["kept"]); // recoverable after reload
  });

  it("an abort during the migration of a localStorage backup keeps the backup (it is removed only after commit)", async () => {
    localStorage.setItem(LS, JSON.stringify([item("legacy")]));
    const s = await fresh();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
      const r = put.apply(this, a);
      queueMicrotask(() => this.transaction.abort());
      return r;
    });
    expect((await s.loadItemsAsync()).map((i) => i.id)).toEqual(["legacy"]);
    expect(JSON.parse(localStorage.getItem(LS)!)).toHaveLength(1); // still there
  });

  it("a synchronous put() failure (e.g. DataCloneError) rejects instead of hanging", async () => {
    const s = await fresh();
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("clone", "DataCloneError"); });
    expect(await s.saveItemsAsync([item("c")])).toEqual({ ok: true });
    expect(localStorage.getItem(LS)).not.toBeNull();
  });
});
