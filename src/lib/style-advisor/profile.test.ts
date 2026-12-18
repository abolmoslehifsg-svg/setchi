// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  EMPTY_DRAFT, PROFILE_STORAGE_KEY, analyzePhoto, clearSavedProfile, hasAnyInput, loadSavedProfile, parseCm, saveProfile, validateDraft, validatePhotoFile,
} from "./profile";
import { DATA_KEYS } from "@/lib/updates";

afterEach(() => localStorage.clear());

describe("input validation", () => {
  it("parses Persian digits, decimals and units; empty is fine; junk is rejected", () => {
    expect(parseCm("۱۷۵")).toBe(175);
    expect(parseCm("175.5 cm")).toBe(175.5);
    expect(parseCm("  ")).toBeUndefined();
    for (const bad of ["abc", "-5", "1e3", "17 5", "1750", "175.555"]) expect(Number.isNaN(parseCm(bad)), bad).toBe(true);
  });
  it("accepts an entirely empty form (everything is optional) and an in-range one", () => {
    const e = validateDraft(EMPTY_DRAFT);
    expect(e.ok && hasAnyInput(e.profile)).toBe(false);
    const r = validateDraft({ ...EMPTY_DRAFT, heightCm: "۱۷۲", chestCm: "98", fit: "slim", styles: ["casual", "casual"], colors: ["black"] });
    expect(r.ok && r.profile).toMatchObject({ heightCm: 172, measurements: { chestCm: 98 }, fit: "slim", styles: ["casual"], colors: ["black"] });
  });
  it("rejects out-of-range values with a message per field (no silent clamping)", () => {
    const r = validateDraft({ ...EMPTY_DRAFT, heightCm: "50", waistCm: "999", shouldersCm: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(Object.keys(r.errors).sort()).toEqual(["heightCm", "shouldersCm", "waistCm"]); expect(r.errors.heightCm).toMatch(/120/); }
  });
  it("unknown style/colour/fit ids are dropped", () => {
    const r = validateDraft({ ...EMPTY_DRAFT, fit: "tight" as never, styles: ["goth" as never, "sporty"], colors: ["pink" as never] });
    expect(r.ok && r.profile).toMatchObject({ fit: undefined, styles: ["sporty"], colors: [] });
  });
});

describe("opt-in persistence", () => {
  it("round-trips, re-validates stored data, and clears", () => {
    expect(loadSavedProfile()).toBeNull();
    const r = validateDraft({ ...EMPTY_DRAFT, heightCm: "170", styles: ["modern"] });
    if (!r.ok) throw new Error();
    expect(saveProfile(r.profile)).toBe(true);
    expect(loadSavedProfile()).toMatchObject({ heightCm: 170, styles: ["modern"] });
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ heightCm: 9999, styles: ["modern"] }));
    expect(loadSavedProfile()).toBeNull(); // tampered value is not trusted
    localStorage.setItem(PROFILE_STORAGE_KEY, "{not json");
    expect(loadSavedProfile()).toBeNull();
    saveProfile(r.profile); clearSavedProfile();
    expect(localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });
  it("private body data is not part of the admin backup keys", () => {
    expect(DATA_KEYS).not.toContain(PROFILE_STORAGE_KEY);
  });
});

describe("photo (extension point only)", () => {
  it("validates type and size; the analyzer is a no-op", async () => {
    expect(validatePhotoFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(validatePhotoFile({ type: "image/gif", size: 1000 })).toMatch(/JPG/);
    expect(validatePhotoFile({ type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/۵/);
    expect(validatePhotoFile({ type: "image/png", size: 0 })).toMatch(/خالی/);
    expect(await analyzePhoto(new Blob(["x"]))).toBeNull();
  });
});
