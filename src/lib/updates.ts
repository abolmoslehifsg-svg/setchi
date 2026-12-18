"use client";

import { CATALOG_UPDATED_EVENT, CATEGORIES_STORAGE_KEY, CATEGORIES_UPDATED_EVENT } from "./catalog-storage";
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

/** Backup file format. Files without these fields (written by older versions) are still accepted as format 1. */
export const BACKUP_FORMAT = "setchi-backup";
export const BACKUP_FORMAT_VERSION = 1;

export type SnapshotResult = { ok: true; snapshot: DataSnapshot } | { ok: false; error: string };

/** Never reports success unless the snapshot list was really persisted. */
export function createSnapshot(label: string): SnapshotResult {
  const snap: DataSnapshot = {
    id: newId("snap"),
    label: label || `پشتیبان ${new Date().toLocaleString("fa-IR")}`,
    createdAt: new Date().toISOString(),
    version: APP_VERSION,
    data: collectLiveData(),
  };
  if (!saveSnapshots([snap, ...loadSnapshots()])) {
    return { ok: false, error: "ذخیره‌ی پشتیبان ناموفق بود (حافظه‌ی مرورگر پر است یا در دسترس نیست). برای نگه‌داشتن داده، «دانلود JSON» بزن." };
  }
  return { ok: true, snapshot: snap };
}

/** merge: keys in the backup overwrite, every other key is left alone. replace: keys NOT in the backup are removed (full restore). */
export type RestoreMode = "merge" | "replace";
export type RestoreResult =
  | { ok: true; mode: RestoreMode; written: number; removed: number; ignoredKeys: string[]; safetySnapshot: boolean }
  | { ok: false; error: string; rolledBack: boolean };

type Validated = { ok: true; data: Record<string, string>; ignoredKeys: string[] } | { ok: false; error: string };

/**
 * Validates a backup BEFORE anything is modified: format + version, shape, every allow-listed value is a string
 * holding valid JSON, and at least one allow-listed key exists. Unknown keys are ignored (and reported), never written.
 * One bad value rejects the whole backup (no half-applied restore).
 */
export function validateBackupData(parsed: unknown): Validated {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "فایل پشتیبان معتبر نیست (ساختار شیء ندارد)." };
  const p = parsed as { format?: unknown; formatVersion?: unknown; data?: unknown };
  if (p.format !== undefined && p.format !== BACKUP_FORMAT) return { ok: false, error: "این فایل، پشتیبان SETCHI نیست." };
  if (p.formatVersion !== undefined && (!Number.isInteger(p.formatVersion) || (p.formatVersion as number) < 1 || (p.formatVersion as number) > BACKUP_FORMAT_VERSION)) {
    return { ok: false, error: "نسخه‌ی فرمت این پشتیبان با این نسخه‌ی برنامه سازگار نیست." };
  }
  if (!p.data || typeof p.data !== "object" || Array.isArray(p.data)) return { ok: false, error: "فایل پشتیبان بخش «data» ندارد." };
  const data: Record<string, string> = {};
  const ignoredKeys: string[] = [];
  for (const [key, value] of Object.entries(p.data as Record<string, unknown>)) {
    if (!DATA_KEYS.includes(key)) { ignoredKeys.push(key); continue; }
    if (typeof value !== "string") return { ok: false, error: `مقدار «${key}» در پشتیبان معتبر نیست.` };
    try { JSON.parse(value); } catch { return { ok: false, error: `مقدار «${key}» در پشتیبان JSON معتبر نیست؛ هیچ داده‌ای تغییر نکرد.` }; }
    data[key] = value;
  }
  if (Object.keys(data).length === 0) return { ok: false, error: "پشتیبان هیچ داده‌ی قابل بازیابی‌ای ندارد." };
  return { ok: true, data, ignoredKeys };
}

/**
 * Applies a validated backup. All-or-nothing as far as localStorage allows: the pre-restore state is captured, and if any
 * write/removal fails everything is rolled back to it. Views are notified only after a fully successful apply.
 */
function applyData(data: Record<string, string>, mode: RestoreMode, ignoredKeys: string[]): RestoreResult {
  if (typeof window === "undefined") return { ok: false, error: "بازیابی فقط در مرورگر ممکن است.", rolledBack: false };
  const before = collectLiveData();
  let safetySnapshot = false;
  if (mode === "replace") {
    // a full restore discards data that is not in the backup: keep a copy of what is there now (best effort, reported)
    safetySnapshot = Object.keys(before).length === 0 ? false : createSnapshot(`قبل از بازیابی ${new Date().toLocaleString("fa-IR")}`).ok;
  }
  const rollback = (): boolean => {
    let clean = true;
    for (const k of DATA_KEYS) {
      try {
        if (k in before) localStorage.setItem(k, before[k]);
        else localStorage.removeItem(k);
      } catch { clean = false; }
    }
    return clean;
  };
  let written = 0;
  let removed = 0;
  try {
    for (const [key, value] of Object.entries(data)) { localStorage.setItem(key, value); written++; }
    if (mode === "replace") {
      for (const k of DATA_KEYS) {
        if (!(k in data) && localStorage.getItem(k) != null) { localStorage.removeItem(k); removed++; }
      }
    }
  } catch {
    const clean = rollback();
    for (const e of CHANGE_EVENTS) emit(e);
    return {
      ok: false,
      rolledBack: clean,
      error: clean
        ? "بازیابی ناموفق بود (حافظه‌ی مرورگر پر است یا در دسترس نیست). داده‌ی قبلی بدون تغییر برگردانده شد."
        : "بازیابی ناموفق بود و برگرداندن کامل داده‌ی قبلی هم ممکن نشد؛ بلافاصله «دانلود JSON» از داده‌ی موجود بگیر و وضعیت را بررسی کن.",
    };
  }
  for (const e of CHANGE_EVENTS) emit(e);
  return { ok: true, mode, written, removed, ignoredKeys, safetySnapshot };
}

export function restoreSnapshot(id: string, mode: RestoreMode = "replace"): RestoreResult {
  const snap = loadSnapshots().find((s) => s.id === id);
  if (!snap) return { ok: false, error: "این پشتیبان پیدا نشد.", rolledBack: false };
  const v = validateBackupData(snap);
  if (!v.ok) return { ok: false, error: v.error, rolledBack: false };
  return applyData(v.data, mode, v.ignoredKeys);
}

export function deleteSnapshot(id: string) {
  saveSnapshots(loadSnapshots().filter((s) => s.id !== id));
}

export function exportSnapshotJson(id?: string): string {
  const snap = id ? loadSnapshots().find((s) => s.id === id) : undefined;
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      ...(snap ?? {
        id: "live",
        label: "داده زنده",
        createdAt: new Date().toISOString(),
        version: APP_VERSION,
        data: collectLiveData(),
      }),
    },
    null,
    2
  );
}

export function importSnapshotJson(raw: string, mode: RestoreMode = "replace"): RestoreResult {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, error: "فایل JSON معتبر نیست؛ هیچ داده‌ای تغییر نکرد.", rolledBack: false }; }
  const v = validateBackupData(parsed);
  if (!v.ok) return { ok: false, error: v.error, rolledBack: false };
  return applyData(v.data, mode, v.ignoredKeys);
}

/** One user-facing sentence for a restore outcome (never "success" for a failed or partial run). */
export function describeRestore(r: RestoreResult): string {
  if (!r.ok) return r.error;
  const parts = [r.mode === "replace" ? "بازیابی کامل انجام شد" : "ادغام انجام شد", `${r.written} بخش نوشته شد`];
  if (r.removed) parts.push(`${r.removed} بخش که در پشتیبان نبود حذف شد`);
  if (r.ignoredKeys.length) parts.push(`${r.ignoredKeys.length} کلید ناشناخته نادیده گرفته شد`);
  if (r.mode === "replace" && !r.safetySnapshot) parts.push("نسخه‌ی ایمنی از داده‌ی قبلی ساخته نشد");
  return `${parts.join(" · ")} — یک‌بار رفرش کن`;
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
