"use client";

import { outfits as baseOutfits } from "@/data/outfits";
import { newId } from "@/lib/id";
import { emit, readJson, writeJson } from "@/lib/storage";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { Outfit } from "@/types";

export const OUTFITS_STORAGE_KEY = "setchi_outfits_v1";
export const OUTFITS_UPDATED_EVENT = "setchi-outfits-updated";

/**
 * Two modes:
 *  - Supabase configured: the `site_outfits` table is the only source of truth (public read, admin write via RLS).
 *    `loadOutfits()` stays synchronous; it returns the last confirmed database rows ([] until the first fetch succeeds)
 *    and lazily starts that fetch. Nothing is written to localStorage and no seed data is shown as if it were published.
 *  - Not configured (local demo): browser localStorage with the bundled seed list, as before.
 */
export type OutfitsState = { status: "idle" | "loading" | "ready" | "error"; error: string | null };
export type OutfitResult = { ok: true; outfits: Outfit[] } | { ok: false; message: string };

type OutfitsClient = {
  from(table: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

let remote: Outfit[] = [];
let state: OutfitsState = { status: "idle", error: null };
let inflight: Promise<void> | null = null;

export const isOutfitsRemote = () => isSupabaseConfigured();
export const getOutfitsState = (): OutfitsState => state;

/** Test hook. */
export function resetOutfitsStoreForTests() {
  remote = [];
  state = { status: "idle", error: null };
  inflight = null;
}

const client = (): OutfitsClient | null => {
  try {
    return getSupabase() as unknown as OutfitsClient | null;
  } catch {
    return null;
  }
};

const setState = (s: OutfitsState) => {
  state = s;
  emit(OUTFITS_UPDATED_EVENT);
};

/** Fetches `site_outfits`. Safe to call repeatedly; concurrent calls share one request. */
export function refreshOutfits(): Promise<void> {
  if (!isOutfitsRemote()) return Promise.resolve();
  if (inflight) return inflight;
  const c = client();
  if (!c) {
    setState({ status: "error", error: "اتصال به Supabase در دسترس نیست." });
    return Promise.resolve();
  }
  if (state.status !== "ready") setState({ status: "loading", error: null });
  inflight = (async () => {
    try {
      const { data, error } = await c.from("site_outfits").select("id,data,sort_order").order("sort_order", { ascending: true }).order("created_at", { ascending: false });
      if (error) {
        setState({ status: "error", error: "بارگذاری استایل‌ها از دیتابیس انجام نشد." });
        return;
      }
      remote = (Array.isArray(data) ? data : [])
        .map((r: { data: unknown }) => r.data as Outfit)
        .filter((o: Outfit | null) => !!o && typeof o === "object" && typeof o.id === "string");
      setState({ status: "ready", error: null });
    } catch {
      setState({ status: "error", error: "بارگذاری استایل‌ها از دیتابیس انجام نشد." });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Admin-edited outfits. In database mode this is exactly what the database returned (possibly empty). */
export function loadOutfits(): Outfit[] {
  if (isOutfitsRemote()) {
    if (state.status === "idle") void refreshOutfits();
    return remote;
  }
  const stored = readJson<unknown>(OUTFITS_STORAGE_KEY, null);
  return Array.isArray(stored) ? (stored as Outfit[]) : baseOutfits;
}

/** Returns false when the browser storage is full (local mode only). */
export function saveOutfits(list: Outfit[]): boolean {
  if (isOutfitsRemote()) return false; // the database is written through saveOutfitRemote only
  const ok = writeJson(OUTFITS_STORAGE_KEY, list);
  if (ok) emit(OUTFITS_UPDATED_EVENT);
  return ok;
}

export function getOutfitByIdLive(id: string): Outfit | undefined {
  return loadOutfits().find((o) => o.id === id);
}

export function upsertOutfit(outfit: Outfit): Outfit[] {
  const list = loadOutfits();
  const exists = list.some((o) => o.id === outfit.id);
  const next = exists ? list.map((o) => (o.id === outfit.id ? outfit : o)) : [outfit, ...list];
  saveOutfits(next);
  return next;
}

export function removeOutfit(id: string): Outfit[] {
  const next = loadOutfits().filter((o) => o.id !== id);
  saveOutfits(next);
  return next;
}

export function resetOutfitsToBase(): Outfit[] {
  saveOutfits(baseOutfits);
  return baseOutfits;
}

const failMsg = (e: { message?: string; code?: string } | null | undefined, fallback: string) => {
  const m = (e?.message || "").toLowerCase();
  if (e?.code === "42501" || m.includes("row-level security") || m.includes("permission denied")) return "دسترسی ادمین لازم است؛ تغییری ذخیره نشد.";
  if (e?.code === "23514" || m.includes("check constraint")) return "داده‌های استایل معتبر نیست (تصویر باید https یا JPEG/PNG/WebP باشد و عنوان فارسی لازم است).";
  return fallback;
};

/** Database write. Success is reported only after the database confirmed the row and the list was re-read. */
export async function saveOutfitRemote(outfit: Outfit): Promise<OutfitResult> {
  const c = client();
  if (!isOutfitsRemote() || !c) return { ok: false, message: "اتصال به Supabase پیکربندی نشده است." };
  try {
    const { error } = await c.from("site_outfits").upsert({ id: outfit.id, data: outfit, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) return { ok: false, message: failMsg(error, "ذخیره در دیتابیس انجام نشد.") };
    inflight = null;
    await refreshOutfits();
    if (state.status !== "ready" || !remote.some((o) => o.id === outfit.id)) return { ok: false, message: "ذخیره تأیید نشد؛ لطفاً دوباره بارگذاری کنید." };
    return { ok: true, outfits: remote };
  } catch {
    return { ok: false, message: "ذخیره در دیتابیس انجام نشد." };
  }
}

export async function deleteOutfitRemote(id: string): Promise<OutfitResult> {
  const c = client();
  if (!isOutfitsRemote() || !c) return { ok: false, message: "اتصال به Supabase پیکربندی نشده است." };
  try {
    const { data, error } = await c.from("site_outfits").delete().eq("id", id).select("id");
    if (error) return { ok: false, message: failMsg(error, "حذف از دیتابیس انجام نشد.") };
    if (Array.isArray(data) && data.length === 0) return { ok: false, message: "حذف انجام نشد (رکورد پیدا نشد یا دسترسی ندارید)." };
    inflight = null;
    await refreshOutfits();
    if (state.status !== "ready") return { ok: false, message: "حذف تأیید نشد؛ لطفاً دوباره بارگذاری کنید." };
    return { ok: true, outfits: remote };
  } catch {
    return { ok: false, message: "حذف از دیتابیس انجام نشد." };
  }
}

/** Inserts the bundled default styles that are not in the database yet (existing rows are never overwritten). */
export async function importBaseOutfitsRemote(): Promise<OutfitResult> {
  const c = client();
  if (!isOutfitsRemote() || !c) return { ok: false, message: "اتصال به Supabase پیکربندی نشده است." };
  try {
    const rows = baseOutfits.map((o, i) => ({ id: o.id, data: o, sort_order: i + 1 }));
    const { error } = await c.from("site_outfits").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) return { ok: false, message: failMsg(error, "افزودن استایل‌های پیش‌فرض به دیتابیس انجام نشد.") };
    inflight = null;
    await refreshOutfits();
    if (state.status !== "ready") return { ok: false, message: "نتیجه تأیید نشد؛ لطفاً دوباره بارگذاری کنید." };
    return { ok: true, outfits: remote };
  } catch {
    return { ok: false, message: "افزودن استایل‌های پیش‌فرض به دیتابیس انجام نشد." };
  }
}

export const newOutfitId = () => newId("o");

/** Client detail page for all outfits (static export cannot prebuild admin items). */
export function outfitHref(id: string): string {
  return `/outfits/view/?id=${encodeURIComponent(id)}`;
}
