"use client";

import { CATALOG_STORAGE_KEY, CATALOG_UPDATED_EVENT, CATEGORIES_STORAGE_KEY, CATEGORIES_UPDATED_EVENT } from "./catalog-storage";
import { STATS_KEYS } from "./admin-stats";
import { CMS_STORAGE_KEYS, CMS_UPDATED } from "./cms/storage";
import { COMMENTS_KEY, COMMENTS_UPDATED_EVENT } from "./comments";
import { CUSTOM_FONTS_KEY, FONTS_UPDATED_EVENT } from "./fonts";
import { newId } from "./id";
import { OUTFITS_STORAGE_KEY, OUTFITS_UPDATED_EVENT } from "./outfits-storage";
import { SITE_CONTENT_KEY, SITE_CONTENT_UPDATED_EVENT } from "./site-content";
import { emit, readList, writeJson } from "./storage";

/** Injected from package.json at build time (see next.config.ts). */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
export const APP_BUILD_LABEL = "SETCHI static · GitHub Pages";

const SNAPSHOTS_KEY = "setchi_data_snapshots_v1";
const MAX_SNAPSHOTS = 20;

/**
 * Admin data covered by backups. This is also the import allow-list: a backup file can
 * never write any other key (accounts, passwords and sessions are deliberately excluded).
 */
export const DATA_KEYS: readonly string[] = [
  SITE_CONTENT_KEY,
  CATALOG_STORAGE_KEY,
  OUTFITS_STORAGE_KEY,
  CATEGORIES_STORAGE_KEY,
  CUSTOM_FONTS_KEY,
  COMMENTS_KEY,
  ...Object.values(STATS_KEYS),
  ...CMS_STORAGE_KEYS,
];

const CHANGE_EVENTS = [
  SITE_CONTENT_UPDATED_EVENT,
  CATALOG_UPDATED_EVENT,
  CATEGORIES_UPDATED_EVENT,
  OUTFITS_UPDATED_EVENT,
  FONTS_UPDATED_EVENT,
  COMMENTS_UPDATED_EVENT,
  CMS_UPDATED,
];

export type DataSnapshot = {
  id: string;
  label: string;
  createdAt: string;
  version: string;
  data: Record<string, string>;
};

export function collectLiveData(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof window === "undefined") return out;
  for (const k of DATA_KEYS) {
    const v = localStorage.getItem(k);
    if (v != null) out[k] = v;
  }
  return out;
}

export const loadSnapshots = (): DataSnapshot[] => readList<DataSnapshot>(SNAPSHOTS_KEY);

export function saveSnapshots(list: DataSnapshot[]): boolean {
  return writeJson(SNAPSHOTS_KEY, list.slice(0, MAX_SNAPSHOTS));
}

export function createSnapshot(label: string): DataSnapshot {
  const snap: DataSnapshot = {
    id: newId("snap"),
    label: label || `پشتیبان ${new Date().toLocaleString("fa-IR")}`,
    createdAt: new Date().toISOString(),
    version: APP_VERSION,
    data: collectLiveData(),
  };
  saveSnapshots([snap, ...loadSnapshots()]);
  return snap;
}

/** Writes allow-listed keys only, then tells every live view to reload. Returns the number of keys restored. */
function applyData(data: Record<string, unknown>): number {
  let restored = 0;
  for (const [key, value] of Object.entries(data)) {
    if (!DATA_KEYS.includes(key) || typeof value !== "string") continue;
    try {
      JSON.parse(value); // every allow-listed key holds JSON; reject anything else
      localStorage.setItem(key, value);
      restored++;
    } catch {
      /* skip invalid / unwritable entry */
    }
  }
  for (const e of CHANGE_EVENTS) emit(e);
  return restored;
}

export function restoreSnapshot(id: string): boolean {
  const snap = loadSnapshots().find((s) => s.id === id);
  return snap ? applyData(snap.data) > 0 : false;
}

export function deleteSnapshot(id: string) {
  saveSnapshots(loadSnapshots().filter((s) => s.id !== id));
}

export function exportSnapshotJson(id?: string): string {
  const snap = id ? loadSnapshots().find((s) => s.id === id) : undefined;
  return JSON.stringify(
    snap ?? {
      id: "live",
      label: "داده زنده",
      createdAt: new Date().toISOString(),
      version: APP_VERSION,
      data: collectLiveData(),
    },
    null,
    2
  );
}

export function importSnapshotJson(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Partial<DataSnapshot> | null;
    if (!parsed?.data || typeof parsed.data !== "object") return false;
    return applyData(parsed.data) > 0;
  } catch {
    return false;
  }
}

export type GhRelease = {
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string;
  body: string;
  prerelease: boolean;
};

export async function fetchGitHubReleases(
  owner = "abolmoslehifsg-svg",
  repo = "setchi"
): Promise<GhRelease[]> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/releases?per_page=15`,
      { headers: { Accept: "application/vnd.github+json" } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as GhRelease[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
