import { newId } from "@/lib/id";
import { readJson, removeKey, writeJson } from "@/lib/storage";
import { WardrobeItem, WardrobeOutfit, WardrobePrefs } from "./types";

const ITEMS_KEY = "setchi_wardrobe_items_v1";
const OUTFITS_KEY = "setchi_wardrobe_outfits_v1";
const PREFS_KEY = "setchi_wardrobe_prefs_v1";
const IDB_NAME = "setchi_wardrobe_idb_v1";
const IDB_STORE = "kv";
const IDB_ITEMS_KEY = "items";

/** کش حافظه برای دسترسی همزمان (TodayStyle و …) */
let itemsCache: WardrobeItem[] | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB پشتیبانی نمی‌شود"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("باز کردن دیتابیس ناموفق"));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/** Drops corrupted entries (null, numbers, objects without an id) so one bad record cannot crash the page. */
const onlyValidItems = (v: unknown): WardrobeItem[] =>
  Array.isArray(v)
    ? (v.filter((x) => !!x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string") as WardrobeItem[])
    : [];

const legacyItems = () => onlyValidItems(readJson<unknown>(ITEMS_KEY, []));

/** همگام — از کش (بعد از loadItemsAsync پر می‌شود) یا localStorage قدیمی */
export function loadItems(): WardrobeItem[] {
  if (typeof window === "undefined") return [];
  if (!itemsCache) itemsCache = legacyItems();
  return itemsCache;
}

/**
 * localStorage only holds items when the last IndexedDB write failed (it is cleared after every
 * successful IDB write), so a non-empty localStorage copy is always newer than IndexedDB.
 */
export async function loadItemsAsync(): Promise<WardrobeItem[]> {
  if (typeof window === "undefined") return [];
  const legacy = legacyItems();
  if (legacy.length) {
    itemsCache = legacy;
    try {
      await idbSet(IDB_ITEMS_KEY, legacy);
      removeKey(ITEMS_KEY);
    } catch {
      /* keep the localStorage copy */
    }
    return legacy;
  }
  try {
    const fromIdb = await idbGet<WardrobeItem[]>(IDB_ITEMS_KEY);
    itemsCache = onlyValidItems(fromIdb);
  } catch (e) {
    console.warn("IDB load failed", e);
    itemsCache = [];
  }
  return itemsCache;
}

export async function saveItemsAsync(
  items: WardrobeItem[]
): Promise<{ ok: boolean; error?: string }> {
  itemsCache = items;
  try {
    await idbSet(IDB_ITEMS_KEY, items);
    removeKey(ITEMS_KEY);
    return { ok: true };
  } catch (idbError) {
    if (writeJson(ITEMS_KEY, items)) return { ok: true };
    console.error("Wardrobe save failed", idbError);
    return {
      ok: false,
      error: "فضای ذخیره‌سازی مرورگر پر است. چند عکس را حذف کن یا فشرده‌تر آپلود کن.",
    };
  }
}

export function loadOutfits(): WardrobeOutfit[] {
  const list = readJson<unknown>(OUTFITS_KEY, []);
  return Array.isArray(list) ? (list as WardrobeOutfit[]) : [];
}

export function saveOutfits(outfits: WardrobeOutfit[]): { ok: boolean; error?: string } {
  return writeJson(OUTFITS_KEY, outfits)
    ? { ok: true }
    : { ok: false, error: "فضای ذخیره‌سازی پر است." };
}

export function loadPrefs(): WardrobePrefs {
  return { preferredColors: [], dislikedColors: [], ...readJson<Partial<WardrobePrefs>>(PREFS_KEY, {}) };
}

export function savePrefs(prefs: WardrobePrefs): void {
  writeJson(PREFS_KEY, prefs);
}

export const uid = () => newId("w");

export const WARDROBE_SOFT_LIMIT = 300;

export function estimateStorageMb(items: WardrobeItem[]): number {
  let bytes = 0;
  for (const it of items) {
    bytes += (it.imageData?.length || 0) * 0.75;
    bytes += 200;
  }
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}
