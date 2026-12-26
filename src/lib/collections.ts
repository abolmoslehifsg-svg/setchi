"use client";

import { newId } from "@/lib/id";
import { emit, readList, writeJson } from "@/lib/storage";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { currentCustomer } from "@/lib/customer-auth";
import { loadLooks, removeLook, saveLook } from "@/lib/account-data";
import type { Outfit } from "@/types";

const KEY = "setchi_user_collections_v1";
export const COLLECTIONS_EVENT = "setchi-collections-updated";

export type SavedLook = {
  id: string;
  outfitId: string;
  titleFa: string;
  image: string;
  productIds: string[];
  totalPrice: number;
  savedAt: number;
  note?: string;
};

/**
 * Supabase configured: the signed-in customer's rows in `user_saved_looks` are the only source (cache below is non-authoritative
 * and only filled from the database; nothing is written to localStorage). Not configured: browser-local demo storage.
 */
export const isLooksRemote = () => isSupabaseConfigured();
let cache: SavedLook[] = [];
let cacheStatus: "idle" | "loading" | "ready" | "error" = "idle";
let cacheUser: string | null = null;
export const getLooksStatus = () => cacheStatus;

export function resetLooksCacheForTests() { cache = []; cacheStatus = "idle"; cacheUser = null; }

/** Re-reads the signed-in customer's looks from the database. Signed out ⇒ empty list (never someone else's data). */
export async function refreshSavedLooks(): Promise<void> {
  if (!isLooksRemote()) return;
  cacheStatus = "loading";
  try {
    const me = await currentCustomer();
    if (!me?.id) { cache = []; cacheUser = null; cacheStatus = "ready"; emit(COLLECTIONS_EVENT); return; }
    const r = await loadLooks(me.id);
    if (cacheUser !== me.id) cache = [];
    cacheUser = me.id;
    if (r.ok) { cache = r.value; cacheStatus = "ready"; } else cacheStatus = "error";
  } catch { cacheStatus = "error"; }
  emit(COLLECTIONS_EVENT);
}

export function loadSavedLooks(): SavedLook[] {
  if (isLooksRemote()) {
    if (cacheStatus === "idle") void refreshSavedLooks();
    return cache;
  }
  return readList<SavedLook>(KEY);
}

export function saveSavedLooks(list: SavedLook[]) {
  if (isLooksRemote()) return; // database mode writes only through the *Remote functions
  if (writeJson(KEY, list)) emit(COLLECTIONS_EVENT);
}

export type LookResult = { ok: true; saved: boolean; list: SavedLook[] } | { ok: false; error: string };

/** Database mode: toggles the look and reports success only after the database confirmed it. */
export async function toggleSaveLookRemote(input: { outfit: Outfit; productIds: string[]; totalPrice: number }): Promise<LookResult> {
  const me = await currentCustomer().catch(() => null);
  if (!me?.id) return { ok: false, error: "برای ذخیرهٔ لوک وارد حساب شو." };
  const key = lookKey(input.productIds);
  const existing = cache.find((l) => l.outfitId === input.outfit.id && lookKey(l.productIds) === key);
  const r = existing
    ? await removeLook(me.id, existing.id)
    : await saveLook(me.id, { outfitId: input.outfit.id, productIds: input.productIds, titleFa: input.outfit.titleFa, image: input.outfit.image, totalPrice: input.totalPrice });
  if (!r.ok) return { ok: false, error: r.error };
  await refreshSavedLooks();
  if (cacheStatus !== "ready") return { ok: false, error: "تغییر ثبت شد ولی بازخوانی انجام نشد؛ صفحه را تازه کن." };
  return { ok: true, saved: !existing, list: cache };
}

export async function removeSavedLookRemote(id: string): Promise<LookResult> {
  const me = await currentCustomer().catch(() => null);
  if (!me?.id) return { ok: false, error: "وارد حساب شو." };
  const r = await removeLook(me.id, id);
  if (!r.ok) return { ok: false, error: r.error };
  await refreshSavedLooks();
  return cacheStatus === "ready" ? { ok: true, saved: false, list: cache } : { ok: false, error: "بازخوانی انجام نشد؛ صفحه را تازه کن." };
}

const lookKey = (ids: string[]) => ids.join(",");

export function isLookSaved(outfitId: string, productIds?: string[]): boolean {
  const looks = loadSavedLooks();
  if (productIds?.length) {
    const key = lookKey(productIds);
    return looks.some((l) => l.outfitId === outfitId && lookKey(l.productIds) === key);
  }
  return looks.some((l) => l.outfitId === outfitId);
}

export function toggleSaveLook(input: {
  outfit: Outfit;
  productIds: string[];
  totalPrice: number;
}): { saved: boolean; list: SavedLook[] } {
  const list = loadSavedLooks();
  const key = input.productIds.join(",");
  const idx = list.findIndex(
    (l) => l.outfitId === input.outfit.id && lookKey(l.productIds) === key
  );
  if (idx >= 0) {
    const next = list.filter((_, i) => i !== idx);
    saveSavedLooks(next);
    return { saved: false, list: next };
  }
  const item: SavedLook = {
    id: newId("look"),
    outfitId: input.outfit.id,
    titleFa: input.outfit.titleFa,
    image: input.outfit.image,
    productIds: input.productIds,
    totalPrice: input.totalPrice,
    savedAt: Date.now(),
  };
  const next = [item, ...list].slice(0, 80);
  saveSavedLooks(next);
  return { saved: true, list: next };
}

export function removeSavedLook(id: string) {
  const next = loadSavedLooks().filter((l) => l.id !== id);
  saveSavedLooks(next);
  return next;
}
