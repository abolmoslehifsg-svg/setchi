"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { readList, writeJson } from "@/lib/storage";

interface FavoritesContextType {
  favorites: string[];
  productFavorites: string[];
  toggleFavorite: (outfitId: string) => void;
  isFavorite: (outfitId: string) => boolean;
  toggleProductFavorite: (productId: string) => void;
  isProductFavorite: (productId: string) => boolean;
  recent: string[];
  addRecent: (outfitId: string) => void;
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

  useEffect(() => {
    setFavorites(readIds(FAV_KEY));
    setProductFavorites(readIds(PRODUCT_FAV_KEY));
    setRecent(readIds(RECENT_KEY));
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) writeJson(FAV_KEY, favorites);
  }, [favorites, ready]);

  useEffect(() => {
    if (ready) writeJson(PRODUCT_FAV_KEY, productFavorites);
  }, [productFavorites, ready]);

  useEffect(() => {
    if (ready) writeJson(RECENT_KEY, recent);
  }, [recent, ready]);

  const toggleFavorite = (outfitId: string) => {
    setFavorites((prev) =>
      prev.includes(outfitId) ? prev.filter((id) => id !== outfitId) : [...prev, outfitId]
    );
  };

  const isFavorite = (id: string) => favorites.includes(id);

  const toggleProductFavorite = (productId: string) => {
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
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used within FavoritesProvider");
  return ctx;
}
