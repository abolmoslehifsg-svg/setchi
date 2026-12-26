"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useCustomerSession } from "@/lib/customer-auth";
import { addRemoteItem, loadRemoteWardrobe, newItemId, removeRemoteItem, saveRemoteState, updateRemoteItem } from "@/lib/wardrobe/remote";
import { WardrobeItem, WardrobeOutfit, WardrobePrefs } from "@/lib/wardrobe/types";
import {
  loadItemsAsync,
  saveItemsAsync,
  loadOutfits,
  saveOutfits,
  loadPrefs,
  savePrefs,
  uid as uid_,
} from "@/lib/wardrobe/storage";

interface WardrobeContextType {
  items: WardrobeItem[];
  outfits: WardrobeOutfit[];
  prefs: WardrobePrefs;
  ready: boolean;
  saveError: string | null;
  addItem: (item: Omit<WardrobeItem, "id" | "createdAt">) => WardrobeItem;
  addItems: (items: Omit<WardrobeItem, "id" | "createdAt">[]) => WardrobeItem[];
  updateItem: (id: string, patch: Partial<WardrobeItem>) => void;
  removeItem: (id: string) => void;
  toggleItemFavorite: (id: string) => void;
  saveOutfit: (outfit: WardrobeOutfit) => void;
  removeOutfit: (id: string) => void;
  setPrefs: (prefs: WardrobePrefs) => void;
  getItem: (id: string) => WardrobeItem | undefined;
  /** true when the wardrobe lives in the account database (Supabase configured). */
  remote: boolean;
  /** remote mode but nobody is signed in: nothing can be saved. */
  needsLogin: boolean;
  /** photos from this browser's old local wardrobe that are not yet in the account. */
  legacyCount: number;
  importLegacy: () => Promise<{ imported: number; failed: number }>;
}
const IMPORTED_KEY = "setchi_wardrobe_imported_v1"; // bookkeeping only: ids already copied to the account (local data is never deleted)
const readImported = (): string[] => { try { const v = JSON.parse(localStorage.getItem(IMPORTED_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };

const WardrobeContext = createContext<WardrobeContextType | null>(null);

export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [outfits, setOutfits] = useState<WardrobeOutfit[]>([]);
  const [prefs, setPrefsState] = useState<WardrobePrefs>({
    preferredColors: [],
    dislikedColors: [],
  });
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const remote = isSupabaseConfigured();
  const { user, ready: sessionReady } = useCustomerSession();
  const uid = user?.source === "supabase" ? user.id ?? null : null;
  const [legacy, setLegacy] = useState<WardrobeItem[]>([]);
  const outfitsRef = useRef<WardrobeOutfit[]>([]);
  const prefsRef = useRef<WardrobePrefs>({ preferredColors: [], dislikedColors: [] });
  outfitsRef.current = outfits; prefsRef.current = prefs;
  const needsLogin = remote && sessionReady && !uid;

  useEffect(() => {
    if (!remote) return;
    if (!sessionReady) return;
    let cancelled = false;
    (async () => {
      if (!uid) { setItems([]); setOutfits([]); setLegacy([]); setReady(true); return; }
      const r = await loadRemoteWardrobe(uid);
      if (cancelled) return;
      if (!r.ok) { setSaveError(`کمد از حساب بارگذاری نشد: ${r.error}`); setReady(true); return; }
      setItems(r.value.items); setOutfits(r.value.outfits);
      if (r.value.prefs) setPrefsState({ ...r.value.prefs, preferredColors: r.value.prefs.preferredColors ?? [], dislikedColors: r.value.prefs.dislikedColors ?? [] });
      setSaveError(null);
      const done = new Set(readImported());
      const local = await loadItemsAsync();
      if (!cancelled) setLegacy(local.filter((i) => !done.has(i.id)));
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [remote, sessionReady, uid]);

  const reportFail = useCallback((what: string, error: string) => setSaveError(`${what} ذخیره نشد: ${error}`), []);
  const syncState = useCallback(async (o: WardrobeOutfit[], p: WardrobePrefs) => {
    if (!uid) return;
    const r = await saveRemoteState(uid, o, p);
    if (!r.ok) reportFail("ترکیب‌ها/تنظیمات", r.error); else setSaveError(null);
  }, [uid, reportFail]);

  useEffect(() => {
    if (remote) return;
    let cancelled = false;
    (async () => {
      const loaded = await loadItemsAsync();
      if (cancelled) return;
      setItems(loaded);
      setOutfits(loadOutfits());
      setPrefsState(loadPrefs());
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [remote]);

  useEffect(() => {
    if (!ready || remote) return;
    let cancelled = false;
    (async () => {
      const res = await saveItemsAsync(items);
      if (cancelled) return;
      if (!res.ok) setSaveError(res.error || "خطای ذخیره");
      else setSaveError(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [items, ready, remote]);

  useEffect(() => {
    if (ready && !remote) saveOutfits(outfits);
  }, [outfits, ready, remote]);

  useEffect(() => {
    if (ready && !remote) savePrefs(prefs);
  }, [prefs, ready, remote]);

  const addRemote = useCallback((data: Omit<WardrobeItem, "id" | "createdAt">, createdAt: number): WardrobeItem => {
    const item: WardrobeItem = { ...data, id: newItemId() || uid_(), createdAt };
    if (!uid) { setSaveError("برای ذخیرهٔ کمد باید وارد حساب شوی."); return item; }
    setItems((prev) => [item, ...prev]);
    const { imageData, ...rest } = data;
    void addRemoteItem(uid, item.id, imageData, rest).then((r) => {
      if (!r.ok) { setItems((prev) => prev.filter((i) => i.id !== item.id)); reportFail("لباس", r.error); }
      else setSaveError(null);
    });
    return item;
  }, [uid, reportFail]);

  const addItem = useCallback((data: Omit<WardrobeItem, "id" | "createdAt">) => {
    if (remote) return addRemote(data, Date.now());
    const item: WardrobeItem = { ...data, id: uid_(), createdAt: Date.now() };
    setItems((prev) => [item, ...prev]);
    return item;
  }, [remote, addRemote]);

  const addItems = useCallback((batch: Omit<WardrobeItem, "id" | "createdAt">[]) => {
    const now = Date.now();
    if (remote) return batch.map((d, i) => addRemote(d, now + i));
    const created: WardrobeItem[] = batch.map((data, i) => ({ ...data, id: uid_(), createdAt: now + i }));
    setItems((prev) => [...created, ...prev]);
    return created;
  }, [remote, addRemote]);

  const updateItem = useCallback((id: string, patch: Partial<WardrobeItem>) => {
    if (!remote) { setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i))); return; }
    if (!uid) return setSaveError("برای ذخیره باید وارد حساب شوی.");
    let before: WardrobeItem | undefined; let after: WardrobeItem | undefined;
    setItems((prev) => prev.map((i) => { if (i.id !== id) return i; before = i; after = { ...i, ...patch }; return after; }));
    queueMicrotask(() => {
      if (!after || !before) return;
      const prevItem = before;
      void updateRemoteItem(uid, after).then((r) => {
        if (!r.ok) { setItems((p) => p.map((i) => (i.id === id ? prevItem : i))); reportFail("تغییرات", r.error); } else setSaveError(null);
      });
    });
  }, [remote, uid, reportFail]);

  const removeItem = useCallback((id: string) => {
    const dropFromOutfits = (prev: WardrobeOutfit[]) => prev.map((o) => ({ ...o, itemIds: o.itemIds.filter((x) => x !== id) })).filter((o) => o.itemIds.length >= 2);
    if (!remote) { setItems((prev) => prev.filter((i) => i.id !== id)); setOutfits(dropFromOutfits); return; }
    if (!uid) return setSaveError("برای ذخیره باید وارد حساب شوی.");
    const removed = items.find((i) => i.id === id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    const nextOutfits = dropFromOutfits(outfitsRef.current);
    setOutfits(nextOutfits);
    void removeRemoteItem(uid, id).then((r) => {
      if (!r.ok) { if (removed) setItems((p) => [removed, ...p]); reportFail("حذف", r.error); }
      else { setSaveError(null); void syncState(nextOutfits, prefsRef.current); }
    });
  }, [remote, uid, items, reportFail, syncState]);

  const toggleItemFavorite = useCallback((id: string) => {
    const cur = items.find((i) => i.id === id);
    if (cur) updateItem(id, { favorite: !cur.favorite });
  }, [items, updateItem]);

  const saveOutfit = useCallback((outfit: WardrobeOutfit) => {
    const prev = outfitsRef.current;
    const i = prev.findIndex((o) => o.id === outfit.id);
    const next = i >= 0 ? prev.map((o, idx) => (idx === i ? outfit : o)) : [outfit, ...prev];
    setOutfits(next);
    if (remote) void syncState(next, prefsRef.current);
  }, [remote, syncState]);

  const removeOutfit = useCallback((id: string) => {
    const next = outfitsRef.current.filter((o) => o.id !== id);
    setOutfits(next);
    if (remote) void syncState(next, prefsRef.current);
  }, [remote, syncState]);

  const setPrefs = useCallback((p: WardrobePrefs) => {
    setPrefsState(p);
    if (remote) void syncState(outfitsRef.current, p);
  }, [remote, syncState]);

  /** Copies this browser's old local wardrobe into the account. Local data is kept; only successfully copied ids are remembered. */
  const importLegacy = useCallback(async () => {
    if (!uid) return { imported: 0, failed: legacy.length };
    let imported = 0, failed = 0;
    const done = new Set(readImported());
    const added: WardrobeItem[] = [];
    for (const old of legacy) {
      const { id: oldId, createdAt: _c, imageData, ...rest } = old; void _c;
      const r = await addRemoteItem(uid, newItemId() || uid_(), imageData, rest);
      if (r.ok) { imported++; done.add(oldId); added.push(r.value); } else failed++;
    }
    try { localStorage.setItem(IMPORTED_KEY, JSON.stringify([...done])); } catch { /* bookkeeping only */ }
    if (added.length) setItems((prev) => [...added, ...prev]);
    setLegacy((l) => l.filter((i) => !done.has(i.id)));
    if (failed) setSaveError(`${failed} مورد منتقل نشد؛ نسخهٔ محلی حفظ شده است و می‌توانی دوباره تلاش کنی.`); else setSaveError(null);
    return { imported, failed };
  }, [uid, legacy]);

  const getItem = useCallback(
    (id: string) => items.find((i) => i.id === id),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      outfits,
      prefs,
      ready,
      saveError,
      addItem,
      addItems,
      updateItem,
      removeItem,
      toggleItemFavorite,
      saveOutfit,
      removeOutfit,
      setPrefs,
      getItem,
      remote,
      needsLogin,
      legacyCount: legacy.length,
      importLegacy,
    }),
    [
      items,
      outfits,
      prefs,
      ready,
      saveError,
      addItem,
      addItems,
      updateItem,
      removeItem,
      toggleItemFavorite,
      saveOutfit,
      removeOutfit,
      setPrefs,
      getItem,
      remote,
      needsLogin,
      legacy.length,
      importLegacy,
    ]
  );

  return (
    <WardrobeContext.Provider value={value}>{children}</WardrobeContext.Provider>
  );
}

export function useWardrobe() {
  const ctx = useContext(WardrobeContext);
  if (!ctx) throw new Error("useWardrobe must be used within WardrobeProvider");
  return ctx;
}
