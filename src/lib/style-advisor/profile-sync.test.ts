import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseProfile } from "./profile";

type Call = { op: string; args: unknown[] };
const h = vi.hoisted(() => ({
  calls: [] as { op: string; args: unknown[] }[],
  row: null as unknown, rowError: null as unknown, upsertError: null as unknown, updateError: null as unknown, deleteError: null as unknown,
  uploadError: null as unknown, removeError: null as unknown, signed: { data: { signedUrl: "https://x/signed" }, error: null } as unknown,
  configured: true,
}));
const rec = (op: string, ...args: unknown[]) => h.calls.push({ op, args });
const client = {
  from: (t: string) => ({
    select: (c: string) => ({ eq: (k: string, v: string) => ({ maybeSingle: async () => { rec("select", t, c, k, v); return { data: h.row, error: h.rowError }; } }) }),
    upsert: async (v: unknown, o: unknown) => { rec("upsert", t, v, o); return { error: h.upsertError }; },
    update: (v: unknown) => ({ eq: async (k: string, id: string) => { rec("update", t, v, k, id); return { error: h.updateError }; } }),
    delete: () => ({ eq: async (k: string, id: string) => { rec("delete", t, k, id); return { error: h.deleteError }; } }),
  }),
  storage: { from: (b: string) => ({
    upload: async (p: string, _blob: unknown, o: unknown) => { rec("upload", b, p, o); return { error: h.uploadError }; },
    remove: async (ps: string[]) => { rec("remove", b, ps); return { error: h.removeError }; },
    createSignedUrl: async (p: string, s: number) => { rec("sign", b, p, s); return h.signed; },
  }) },
};
vi.mock("@/lib/supabase/client", () => ({ getSupabase: () => (h.configured ? client : null), isSupabaseConfigured: () => h.configured }));

import { deleteRemoteAll, deleteRemotePhoto, getRemotePhotoUrl, loadRemoteProfile, photoPathOf, saveRemoteProfile, uploadRemotePhoto } from "./profile-sync";

const UID = "11111111-1111-1111-1111-111111111111";
const prof = { heightCm: 175, measurements: { chestCm: 100 }, styles: ["casual" as const], colors: ["black" as const] };
const ops = () => h.calls.map((c: Call) => c.op);
beforeEach(() => { h.calls.length = 0; Object.assign(h, { row: null, rowError: null, upsertError: null, updateError: null, deleteError: null, uploadError: null, removeError: null, configured: true, signed: { data: { signedUrl: "https://x/signed" }, error: null } }); });

describe("parseProfile (untrusted data)", () => {
  it("accepts a valid profile and drops everything invalid", () => {
    expect(parseProfile({ heightCm: 175, styles: ["casual", "evil"], colors: ["black"], measurements: { chestCm: 100 } })).toMatchObject({ heightCm: 175, styles: ["casual"], colors: ["black"] });
    expect(parseProfile({ heightCm: 5000, styles: ["casual"] })).toBeNull(); // out of range -> whole profile rejected
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile("x")).toBeNull();
    expect(parseProfile({})).toBeNull();
  });
});

describe("loadRemoteProfile", () => {
  it("reads only the caller's row and validates it", async () => {
    h.row = { profile: { heightCm: 180, styles: ["modern"], measurements: {}, colors: [] }, photo_path: photoPathOf(UID) };
    const r = await loadRemoteProfile(UID);
    expect(r).toMatchObject({ ok: true, value: { hasPhoto: true, profile: { heightCm: 180 } } });
    expect(h.calls[0]).toMatchObject({ op: "select", args: ["style_profiles", "profile, photo_path", "user_id", UID] });
  });
  it("no row -> empty; corrupt data -> null profile; someone else's photo path is not trusted", async () => {
    expect(await loadRemoteProfile(UID)).toEqual({ ok: true, value: { profile: null, hasPhoto: false } });
    h.row = { profile: { heightCm: -1 }, photo_path: "other/photo" };
    expect(await loadRemoteProfile(UID)).toEqual({ ok: true, value: { profile: null, hasPhoto: false } });
  });
  it("database/network errors and a missing Supabase configuration are reported, never thrown", async () => {
    h.rowError = { message: "boom" };
    expect((await loadRemoteProfile(UID)).ok).toBe(false);
    h.configured = false;
    expect(await loadRemoteProfile(UID)).toMatchObject({ ok: false });
  });
});

describe("saveRemoteProfile", () => {
  it("upserts user_id + profile only (photo_path is never touched here)", async () => {
    expect(await saveRemoteProfile(UID, prof)).toEqual({ ok: true, value: true });
    expect(h.calls[0]).toMatchObject({ op: "upsert", args: ["style_profiles", { user_id: UID, profile: prof }, { onConflict: "user_id" }] });
    expect(Object.keys((h.calls[0].args[1] as object))).toEqual(["user_id", "profile"]);
  });
  it("reports a failed save", async () => {
    h.upsertError = { message: "x" };
    expect((await saveRemoteProfile(UID, prof)).ok).toBe(false);
  });
});

describe("photo", () => {
  const photo = { blob: new Blob(["x"], { type: "image/jpeg" }), mime: "image/jpeg" };
  it("uploads to the owner's fixed private path (upsert) and records it on the row", async () => {
    expect((await uploadRemotePhoto(UID, photo)).ok).toBe(true);
    expect(h.calls[0]).toMatchObject({ op: "upload", args: ["style-photos", `${UID}/photo`, { contentType: "image/jpeg", upsert: true }] });
    expect(h.calls[1]).toMatchObject({ op: "upsert", args: ["style_profiles", { user_id: UID, photo_path: `${UID}/photo` }, { onConflict: "user_id" }] });
  });
  it("wrong type or size is rejected before any network call", async () => {
    expect((await uploadRemotePhoto(UID, { blob: new Blob(["x"]), mime: "image/gif" })).ok).toBe(false);
    expect((await uploadRemotePhoto(UID, { blob: new Blob([]), mime: "image/png" })).ok).toBe(false);
    expect(h.calls).toEqual([]);
  });
  it("an upload failure never writes the row; a row failure removes the just-uploaded file", async () => {
    h.uploadError = { message: "x" };
    expect((await uploadRemotePhoto(UID, photo)).ok).toBe(false);
    expect(ops()).toEqual(["upload"]);
    h.calls.length = 0; h.uploadError = null; h.upsertError = { message: "x" };
    expect((await uploadRemotePhoto(UID, photo)).ok).toBe(false);
    expect(ops()).toEqual(["upload", "upsert", "remove"]);
  });
  it("signed URL is short-lived and for the owner's path only", async () => {
    expect(await getRemotePhotoUrl(UID)).toEqual({ ok: true, value: "https://x/signed" });
    expect(h.calls[0]).toMatchObject({ op: "sign", args: ["style-photos", `${UID}/photo`, 600] });
    h.signed = { data: null, error: { message: "x" } };
    expect((await getRemotePhotoUrl(UID)).ok).toBe(false);
  });
  it("deleting the photo removes the file then clears the column", async () => {
    expect((await deleteRemotePhoto(UID)).ok).toBe(true);
    expect(ops()).toEqual(["remove", "update"]);
    expect(h.calls[1].args).toEqual(["style_profiles", { photo_path: null }, "user_id", UID]);
  });
});

describe("deleteRemoteAll", () => {
  it("removes the photo file first, then the row", async () => {
    expect((await deleteRemoteAll(UID)).ok).toBe(true);
    expect(ops()).toEqual(["remove", "delete"]);
  });
  it("if the file can not be removed the row is kept (so the file is not orphaned) and the failure is reported", async () => {
    h.removeError = { message: "x" };
    expect((await deleteRemoteAll(UID)).ok).toBe(false);
    expect(ops()).toEqual(["remove"]);
  });
});
