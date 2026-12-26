"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { readList, writeJson } from "@/lib/storage";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useCustomerSession } from "@/lib/customer-auth";
import { loadFavorites, setOutfitFavorite, setProductFavorite } from "@/lib/account-data";

interface FavoritesContextType {
  favorites: string[];
  productFavorites: string[];
  toggleFavorite: (outfitId: string) => void;
  isFavorite: (outfitId: string) => boolean;
  toggleProductFavorite: (productId: string) => void;
  isProductFavorite: (productId: string) => boolean;
  recent: string[];
  addRecent: (outfitId: string) => void;
  /** Supabase mode only: true while the account's favourites are being loaded. */
  loading?: boolean;
}

const FavoritesContext = createContext<FavoritesContextType | null>(null);
const FAV_KEY = "setchi_favorites";
const PRODUCT_FAV_KEY = "setchi_product_favorites";
const RECENT_KEY = "setchi_recent";

const readIds = (key: string) => readList<unknown>(key).filter((v): v is string => typeof v === "string");

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [productFavorites, setProductFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  // Supabase mode: favourites belong to the signed-in account and live in the database (user_outfit_favorites / wishlists).
  // Browser storage is then used only for the non-authoritative "recently viewed" list.
  const remote = isSupabaseConfigured();
  const { user, ready: sessionReady } = useCustomerSession();
  const userId = remote ? user?.id ?? null : null;
  const [loading, setLoading] = useState(remote);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = useCallback((t: string) => {
    setNotice(t);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 3500);
  }, []);

  useEffect(() => {
    if (!remote) setFavorites(readIds(FAV_KEY));
    if (!remote) setProductFavorites(readIds(PRODUCT_FAV_KEY));
    setRecent(readIds(RECENT_KEY));
    setReady(true);
  }, [remote]);

  useEffect(() => {
    if (!remote || !sessionReady) return;
    let alive = true;
    if (!userId) { setFavorites([]); setProductFavorites([]); setLoading(false); return; }
    setLoading(true);
    void loadFavorites(userId).then((r) => {
      if (!alive) return;
      if (r.ok) { setFavorites(r.value.outfits); setProductFavorites(r.value.products); } else say(r.error);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [remote, sessionReady, userId, say]);

  useEffect(() => {
    if (ready && !remote) writeJson(FAV_KEY, favorites);
  }, [favorites, ready, remote]);

  useEffect(() => {
    if (ready && !remote) writeJson(PRODUCT_FAV_KEY, productFavorites);
  }, [productFavorites, ready, remote]);

  useEffect(() => {
    if (ready) writeJson(RECENT_KEY, recent);
  }, [recent, ready]);

  const toggleFavorite = (outfitId: string) => {
    if (remote) {
      const on = !favorites.includes(outfitId);
      void setOutfitFavorite(userId ?? "", outfitId, on).then((r) => {
        if (!r.ok) return say(r.error);
        setFavorites((prev) => (on ? (prev.includes(outfitId) ? prev : [outfitId, ...prev]) : prev.filter((id) => id !== outfitId)));
      });
      return;
    }
    setFavorites((prev) =>
      prev.includes(outfitId) ? prev.filter((id) => id !== outfitId) : [...prev, outfitId]
    );
  };

  const isFavorite = (id: string) => favorites.includes(id);

  const toggleProductFavorite = (productId: string) => {
    if (remote) {
      const on = !productFavorites.includes(productId);
      void setProductFavorite(userId ?? "", productId, on).then((r) => {
        if (!r.ok) return say(r.error);
        setProductFavorites((prev) => (on ? (prev.includes(productId) ? prev : [productId, ...prev]) : prev.filter((id) => id !== productId)));
      });
      return;
    }
    setProductFavorites((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const isProductFavorite = (id: string) => productFavorites.includes(id);

  const addRecent = (outfitId: string) => {
    setRecent((prev) => [outfitId, ...prev.filter((id) => id !== outfitId)].slice(0, 12));
  };

  return (
    <FavoritesContext.Provider
      value={{
        favorites,
        productFavorites,
        toggleFavorite,
        isFavorite,
        toggleProductFavorite,
        isProductFavorite,
        recent,
        addRecent,
        loading,
      }}
    >
      {children}
      {notice && (
        <div role="alert" dir="rtl" className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--foreground)] px-4 py-2 text-xs text-[var(--background)] shadow-lg">
          {notice}
        </div>
      )}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used within FavoritesProvider");
  return ctx;
}
