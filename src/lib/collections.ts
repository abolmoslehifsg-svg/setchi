"use client";

import { newId } from "@/lib/id";
import { emit, readList, writeJson } from "@/lib/storage";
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

export function loadSavedLooks(): SavedLook[] {
  return readList<SavedLook>(KEY);
}

export function saveSavedLooks(list: SavedLook[]) {
  if (writeJson(KEY, list)) emit(COLLECTIONS_EVENT);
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
