// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSnapshot, DATA_KEYS, describeRestore, exportSnapshotJson, importSnapshotJson, loadSnapshots, restoreSnapshot, validateBackupData } from "./updates";

const [K1, K2, K3] = DATA_KEYS;
const backup = (data: Record<string, string>, extra: Record<string, unknown> = {}) => JSON.stringify({ id: "x", label: "t", createdAt: "2026-01-01", version: "1", data, ...extra });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("backup validation happens before anything is touched", () => {
  it("rejects invalid JSON, wrong shape, wrong format, newer format version, bad values, empty/unknown-only data", () => {
    localStorage.setItem(K1, '{"keep":1}');
    for (const raw of ["not json", "[]", "null", backup({}), backup({ unknown_key: "1" }), backup({ [K1]: "{broken" }), JSON.stringify({ data: { [K1]: 5 } }),
      backup({ [K1]: "1" }, { format: "other" }), backup({ [K1]: "1" }, { format: "setchi-backup", formatVersion: 99 })]) {
      const r = importSnapshotJson(raw);
      expect(r.ok, raw).toBe(false);
    }
    expect(localStorage.getItem(K1)).toBe('{"keep":1}'); // original data untouched after every rejection
  });
  it("one invalid allow-listed value rejects the WHOLE backup (no half-applied restore)", () => {
    localStorage.setItem(K1, '"old1"');
    const r = importSnapshotJson(backup({ [K1]: '"new1"', [K2]: "{broken" }));
    expect(r.ok).toBe(false);
    expect(localStorage.getItem(K1)).toBe('"old1"');
    expect(localStorage.getItem(K2)).toBeNull();
  });
  it("accepts legacy files (no format fields) and the current exported format; unknown keys are ignored and reported, never written", () => {
    const r = importSnapshotJson(backup({ [K1]: '"a"', evil_key: '"x"', setchi_customer_session: '"x"' }));
    expect(r).toMatchObject({ ok: true, written: 1, ignoredKeys: ["evil_key", "setchi_customer_session"] });
    expect(localStorage.getItem("evil_key")).toBeNull();
    const exported = JSON.parse(exportSnapshotJson());
    expect(exported).toMatchObject({ format: "setchi-backup", formatVersion: 1 });
    expect(validateBackupData(exported).ok).toBe(true); // round trip
    localStorage.clear();
    expect(validateBackupData(JSON.parse(exportSnapshotJson())).ok).toBe(false); // an empty export has nothing to restore
  });
});

describe("merge vs full restore", () => {
  it("replace removes allow-listed keys that are missing from the backup; merge keeps them", () => {
    localStorage.setItem(K1, '"old1"'); localStorage.setItem(K2, '"old2"');
    const raw = backup({ [K1]: '"new1"' });
    const merged = importSnapshotJson(raw, "merge");
    expect(merged).toMatchObject({ ok: true, written: 1, removed: 0 });
    expect(localStorage.getItem(K2)).toBe('"old2"');
    const full = importSnapshotJson(raw, "replace");
    expect(full).toMatchObject({ ok: true, written: 1, removed: 1 });
    expect(localStorage.getItem(K1)).toBe('"new1"');
    expect(localStorage.getItem(K2)).toBeNull();
  });
  it("a full restore first stores a safety snapshot of what it is about to discard, and says so", () => {
    localStorage.setItem(K2, '"precious"');
    const r = importSnapshotJson(backup({ [K1]: '"n"' }), "replace");
    expect(r).toMatchObject({ ok: true, safetySnapshot: true });
    expect(loadSnapshots()[0].data[K2]).toBe('"precious"');
  });
  it("restoring a stored snapshot honours the mode", () => {
    localStorage.setItem(K1, '"s"');
    const c = createSnapshot("t");
    expect(c.ok).toBe(true);
    localStorage.setItem(K2, '"later"');
    const r = restoreSnapshot((c as { snapshot: { id: string } }).snapshot.id, "replace");
    expect(r).toMatchObject({ ok: true, removed: 1 });
    expect(localStorage.getItem(K2)).toBeNull();
    expect(restoreSnapshot("missing").ok).toBe(false);
  });
});

describe("failures are reported, never shown as success", () => {
  it("createSnapshot reports failure when the snapshot list cannot be stored", () => {
    localStorage.setItem(K1, '"x"');
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    const r = createSnapshot("t");
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/ناموفق/);
  });
  it("a write that fails halfway rolls everything back to the previous state and reports it", () => {
    localStorage.setItem(K1, '"old1"'); localStorage.setItem(K2, '"old2"');
    const real = Storage.prototype.setItem;
    let n = 0;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === K3 && n++ === 0) throw new DOMException("full", "QuotaExceededError"); // fails on the 3rd key only the first time
      return real.call(this, k, v);
    });
    const r = importSnapshotJson(backup({ [K1]: '"new1"', [K2]: '"new2"', [K3]: '"new3"' }), "merge");
    expect(r).toMatchObject({ ok: false, rolledBack: true });
    expect(localStorage.getItem(K1)).toBe('"old1"');
    expect(localStorage.getItem(K2)).toBe('"old2"');
    expect(localStorage.getItem(K3)).toBeNull();
    expect(describeRestore(r)).toMatch(/بدون تغییر/);
  });
  it("describeRestore never says success for a failure and mentions removals / ignored keys / missing safety copy", () => {
    expect(describeRestore({ ok: false, error: "خطا", rolledBack: true })).toBe("خطا");
    const t = describeRestore({ ok: true, mode: "replace", written: 2, removed: 1, ignoredKeys: ["a"], safetySnapshot: false });
    expect(t).toMatch(/حذف شد/); expect(t).toMatch(/نادیده/); expect(t).toMatch(/نسخه‌ی ایمنی/);
  });
});
