"use client";

import { outfits as baseOutfits } from "@/data/outfits";
import { newId } from "@/lib/id";
import { emit, readJson, writeJson } from "@/lib/storage";
import { Outfit } from "@/types";

export const OUTFITS_STORAGE_KEY = "setchi_outfits_v1";
export const OUTFITS_UPDATED_EVENT = "setchi-outfits-updated";

/** Admin-edited outfits, falling back to the seed list. An empty array is an intentional clear. */
export function loadOutfits(): Outfit[] {
  const stored = readJson<unknown>(OUTFITS_STORAGE_KEY, null);
  return Array.isArray(stored) ? (stored as Outfit[]) : baseOutfits;
}

/** Returns false when the browser storage is full. */
export function saveOutfits(list: Outfit[]): boolean {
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

export const newOutfitId = () => newId("o");

/** Client detail page for all outfits (static export cannot prebuild admin items). */
export function outfitHref(id: string): string {
  return `/outfits/view/?id=${encodeURIComponent(id)}`;
}
