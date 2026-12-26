"use client";

import { getSupabase } from "@/lib/supabase/client";
import type { WardrobeItem, WardrobeOutfit, WardrobePrefs } from "./types";

/**
 * Wardrobe in Supabase: rows in `wardrobe_items` (RLS: owner only), photos in the PRIVATE bucket `wardrobe-photos`
 * (object name `<uid>/<uuid>.<ext>`, owner-only policies) shown through short-lived signed URLs, and combos/prefs in
 * `user_wardrobe_state`. Nothing here falls back to browser storage: every function returns the database's answer.
 */
export type WResult<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): WResult<T> => ({ ok: false, error });
const NO_DB = "اتصال به حساب برقرار نیست.";
const NET = "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.";
const BUCKET = "wardrobe-photos";
const SIGN_SECONDS = 3600;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => { try { return getSupabase(); } catch { return null; } };

type Row = {
  id: string; image_url: string; name: string | null; category: string; main_color: string | null; style: string | null;
  season: string | null; fit: string | null; meta: Record<string, unknown> | null; created_at: string;
};
const COLS = "id,image_url,name,category,main_color,style,season,fit,meta,created_at";

export function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { blob: new Blob([bytes], { type: m[1] }), ext: EXT[m[1]] };
}

function toRow(userId: string, id: string, path: string, it: Omit<WardrobeItem, "id" | "createdAt" | "imageData">) {
  return {
    id, user_id: userId, image_url: path, name: it.name, category: it.category, main_color: it.mainColor, style: it.style, season: it.season, fit: it.fit,
    meta: { subcategory: it.subcategory, secondaryColors: it.secondaryColors, pattern: it.pattern, brand: it.brand, size: it.size, notes: it.notes, favorite: !!it.favorite },
  };
}
function fromRow(r: Row, url: string): WardrobeItem {
  const m = (r.meta ?? {}) as Record<string, unknown>;
  return {
    id: r.id, imageData: url, name: r.name ?? "", category: r.category as WardrobeItem["category"], mainColor: r.main_color ?? "",
    secondaryColors: Array.isArray(m.secondaryColors) ? (m.secondaryColors as string[]) : [],
    pattern: (m.pattern as WardrobeItem["pattern"]) ?? "solid", style: (r.style ?? "casual") as WardrobeItem["style"],
    season: (r.season ?? "all") as WardrobeItem["season"], fit: (r.fit ?? "regular") as WardrobeItem["fit"],
    subcategory: m.subcategory as string | undefined, brand: m.brand as string | undefined, size: m.size as string | undefined,
    notes: m.notes as string | undefined, favorite: m.favorite === true, createdAt: Date.parse(r.created_at) || Date.now(),
  };
}

export async function loadRemoteWardrobe(userId: string): Promise<WResult<{ items: WardrobeItem[]; outfits: WardrobeOutfit[]; prefs: WardrobePrefs | null }>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { data, error } = await c.from("wardrobe_items").select(COLS).eq("user_id", userId).order("created_at", { ascending: false });
    if (error) return fail(error.message || NET);
    const rows = (data ?? []) as Row[];
    const urls = new Map<string, string>();
    if (rows.length) {
      const s = await c.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.image_url), SIGN_SECONDS);
      if (s.error) return fail(s.error.message || NET);
      for (const e of (s.data ?? []) as { path: string | null; signedUrl: string | null }[]) if (e.path && e.signedUrl) urls.set(e.path, e.signedUrl);
    }
    const st = await c.from("user_wardrobe_state").select("outfits,prefs").eq("user_id", userId).maybeSingle();
    if (st.error) return fail(st.error.message || NET);
    return {
      ok: true,
      value: {
        items: rows.map((r) => fromRow(r, urls.get(r.image_url) ?? "")),
        outfits: Array.isArray(st.data?.outfits) ? (st.data.outfits as WardrobeOutfit[]) : [],
        prefs: st.data?.prefs && typeof st.data.prefs === "object" ? (st.data.prefs as WardrobePrefs) : null,
      },
    };
  } catch { return fail(NET); }
}

/** Uploads the photo, then inserts the row; if the insert fails the uploaded object is removed again. */
export async function addRemoteItem(userId: string, id: string, imageData: string, it: Omit<WardrobeItem, "id" | "createdAt" | "imageData">): Promise<WResult<WardrobeItem>> {
  const c = db(); if (!c) return fail(NO_DB);
  const parsed = dataUrlToBlob(imageData);
  if (!parsed) return fail("فرمت عکس پشتیبانی نمی‌شود (فقط JPG، PNG یا WebP).");
  if (parsed.blob.size > 5 * 1024 * 1024) return fail("حجم عکس بیش از ۵ مگابایت است.");
  const path = `${userId}/${id}.${parsed.ext}`;
  try {
    const up = await c.storage.from(BUCKET).upload(path, parsed.blob, { contentType: parsed.blob.type, upsert: false });
    if (up.error) return fail(up.error.message || NET);
    const ins = await c.from("wardrobe_items").insert(toRow(userId, id, path, it)).select(COLS).single();
    if (ins.error || !ins.data) {
      await c.storage.from(BUCKET).remove([path]);
      return fail(ins.error?.message || NET);
    }
    return { ok: true, value: fromRow(ins.data as Row, imageData) };
  } catch { return fail(NET); }
}

export async function updateRemoteItem(userId: string, item: WardrobeItem): Promise<WResult<true>> {
  const c = db(); if (!c) return fail(NO_DB);
  const { id, imageData: _img, createdAt: _c, ...rest } = item; void _img; void _c;
  const row = toRow(userId, id, "", rest);
  const patch = { name: row.name, category: row.category, main_color: row.main_color, style: row.style, season: row.season, fit: row.fit, meta: row.meta, updated_at: new Date().toISOString() };
  try {
    const { error } = await c.from("wardrobe_items").update(patch).eq("id", id).eq("user_id", userId);
    return error ? fail(error.message || NET) : { ok: true, value: true };
  } catch { return fail(NET); }
}

export async function removeRemoteItem(userId: string, id: string): Promise<WResult<true>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const sel = await c.from("wardrobe_items").select("image_url").eq("id", id).eq("user_id", userId).maybeSingle();
    if (sel.error) return fail(sel.error.message || NET);
    const del = await c.from("wardrobe_items").delete().eq("id", id).eq("user_id", userId);
    if (del.error) return fail(del.error.message || NET);
    if (sel.data?.image_url) await c.storage.from(BUCKET).remove([sel.data.image_url as string]);
    return { ok: true, value: true };
  } catch { return fail(NET); }
}

export async function saveRemoteState(userId: string, outfits: WardrobeOutfit[], prefs: WardrobePrefs): Promise<WResult<true>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { error } = await c.from("user_wardrobe_state").upsert({ user_id: userId, outfits, prefs, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    return error ? fail(error.message || NET) : { ok: true, value: true };
  } catch { return fail(NET); }
}

export const newItemId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "");
