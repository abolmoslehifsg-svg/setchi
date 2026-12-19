/**
 * Style Advisor — optional profile: types, input validation and (opt-in) on-device persistence.
 *
 * Everything is optional. Nothing here is sent anywhere: the profile lives in component state and, only if the user ticks
 * "save on this device", in localStorage under its own key. That key is deliberately NOT part of the admin backup
 * (`DATA_KEYS`), so private body information is never exported. Photos are never part of the profile.
 */
import type { ColorPreference, FashionStyle, FitPreference } from "@/types";
import { readJson, removeKey, writeJson } from "@/lib/storage";
import { toLatinDigits } from "@/lib/numbers";

export const PROFILE_STORAGE_KEY = "setchi_style_advisor_v1";

export type Measurements = { chestCm?: number; waistCm?: number; hipsCm?: number; shouldersCm?: number; inseamCm?: number };
export type StyleProfile = {
  heightCm?: number;
  measurements: Measurements;
  fit?: FitPreference;
  styles: FashionStyle[];
  colors: ColorPreference[];
};

export const EMPTY_PROFILE: StyleProfile = { measurements: {}, styles: [], colors: [] };

export const STYLE_IDS: readonly FashionStyle[] = ["streetwear", "casual", "sporty", "minimalist", "modern", "smart-casual"];
export const COLOR_IDS: readonly ColorPreference[] = ["black", "white", "gray", "beige", "navy", "olive", "brown", "earth", "colorful"];
export const FIT_IDS: readonly FitPreference[] = ["oversized", "regular", "slim"];

/** Allowed ranges (cm). Outside them the input is rejected with a message instead of being clamped silently. */
export const RANGES = {
  heightCm: { min: 120, max: 230, label: "قد" },
  chestCm: { min: 60, max: 200, label: "دور سینه" },
  waistCm: { min: 45, max: 200, label: "دور کمر" },
  hipsCm: { min: 60, max: 210, label: "دور باسن" },
  shouldersCm: { min: 30, max: 70, label: "عرض شانه" },
  inseamCm: { min: 50, max: 110, label: "فاصله‌ی فاق تا مچ" },
} as const;
export type NumericField = keyof typeof RANGES;

/** Raw text of the form (what the user typed). */
export type ProfileDraft = {
  heightCm: string;
  chestCm: string;
  waistCm: string;
  hipsCm: string;
  shouldersCm: string;
  inseamCm: string;
  fit: FitPreference | "";
  styles: FashionStyle[];
  colors: ColorPreference[];
};

export const EMPTY_DRAFT: ProfileDraft = { heightCm: "", chestCm: "", waistCm: "", hipsCm: "", shouldersCm: "", inseamCm: "", fit: "", styles: [], colors: [] };

export type ValidationResult = { ok: true; profile: StyleProfile } | { ok: false; errors: Partial<Record<NumericField, string>> };

/** "۱۷۵", "175 cm", "175.5" -> number; "" -> undefined; anything else -> NaN (rejected). */
export function parseCm(text: string): number | undefined {
  const t = toLatinDigits(String(text ?? "")).replace(/٫/g, ".").replace(/[,،]/g, ".").trim().replace(/\s*(cm|سانتی‌?متر|سانتی)$/i, "");
  if (t === "") return undefined;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return Number.NaN;
  return Number(t);
}

export function validateDraft(d: ProfileDraft): ValidationResult {
  const errors: Partial<Record<NumericField, string>> = {};
  const values: Partial<Record<NumericField, number>> = {};
  for (const field of Object.keys(RANGES) as NumericField[]) {
    const v = parseCm(d[field]);
    if (v === undefined) continue;
    const { min, max, label } = RANGES[field];
    if (Number.isNaN(v) || v < min || v > max) errors[field] = `${label} را به سانتی‌متر و بین ${min} تا ${max} وارد کن (یا خالی بگذار).`;
    else values[field] = v;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    profile: {
      heightCm: values.heightCm,
      measurements: { chestCm: values.chestCm, waistCm: values.waistCm, hipsCm: values.hipsCm, shouldersCm: values.shouldersCm, inseamCm: values.inseamCm },
      fit: (FIT_IDS as readonly string[]).includes(d.fit) ? (d.fit as FitPreference) : undefined,
      styles: STYLE_IDS.filter((s) => d.styles.includes(s)),
      colors: COLOR_IDS.filter((c) => d.colors.includes(c)),
    },
  };
}

/** True when the user filled in anything at all (results need at least one input; every single field stays optional). */
export function hasAnyInput(p: StyleProfile): boolean {
  return p.heightCm !== undefined || Object.values(p.measurements).some((v) => v !== undefined) || !!p.fit || p.styles.length > 0 || p.colors.length > 0;
}

export function profileToDraft(p: StyleProfile): ProfileDraft {
  const s = (n?: number) => (n === undefined ? "" : String(n));
  const m = p.measurements;
  return { heightCm: s(p.heightCm), chestCm: s(m.chestCm), waistCm: s(m.waistCm), hipsCm: s(m.hipsCm), shouldersCm: s(m.shouldersCm), inseamCm: s(m.inseamCm), fit: p.fit ?? "", styles: p.styles, colors: p.colors };
}

// ---------- opt-in persistence (this device only) ----------

/** Reads the saved profile, re-validating every field (stored data is untrusted: it may be edited or from an older version). */
export function loadSavedProfile(): StyleProfile | null {
  return parseProfile(readJson<unknown>(PROFILE_STORAGE_KEY, null));
}

/** Turns untrusted data (localStorage, or a database row) into a valid profile, or null. Every field is re-validated. */
export function parseProfile(raw: unknown): StyleProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const draft: ProfileDraft = {
    ...EMPTY_DRAFT,
    heightCm: typeof o.heightCm === "number" ? String(o.heightCm) : "",
    fit: typeof o.fit === "string" ? (o.fit as FitPreference) : "",
    styles: Array.isArray(o.styles) ? (o.styles.filter((x) => typeof x === "string") as FashionStyle[]) : [],
    colors: Array.isArray(o.colors) ? (o.colors.filter((x) => typeof x === "string") as ColorPreference[]) : [],
  };
  const m = (o.measurements && typeof o.measurements === "object" ? o.measurements : {}) as Record<string, unknown>;
  for (const f of ["chestCm", "waistCm", "hipsCm", "shouldersCm", "inseamCm"] as const) if (typeof m[f] === "number") draft[f] = String(m[f]);
  const r = validateDraft(draft);
  return r.ok && hasAnyInput(r.profile) ? r.profile : null;
}

/** Returns false when the browser refused the write (private mode / quota). */
export const saveProfile = (p: StyleProfile): boolean => writeJson(PROFILE_STORAGE_KEY, p);
export const clearSavedProfile = (): void => removeKey(PROFILE_STORAGE_KEY);

// ---------- photo ----------

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function validatePhotoFile(f: { type: string; size: number }): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(f.type)) return "فقط تصویر JPG، PNG یا WebP پذیرفته می‌شود.";
  if (f.size <= 0) return "فایل خالی است.";
  if (f.size > PHOTO_MAX_BYTES) return "حجم عکس حداکثر ۵ مگابایت است.";
  return null;
}

/**
 * Extension point for a FUTURE photo analysis (not implemented: no computer vision). The photo is only stored on the
 * user's own account when they choose to (see profile-sync.ts) and shown back to them; it is never analysed.
 */
export type PhotoAnalyzer = (photo: Blob) => Promise<Partial<StyleProfile> | null>;
export const analyzePhoto: PhotoAnalyzer = async () => null;
