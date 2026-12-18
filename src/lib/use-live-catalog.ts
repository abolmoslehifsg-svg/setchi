"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAllProducts, LiveProduct, products as seedProducts } from "@/data/products";
import { CATALOG_UPDATED_EVENT, CATEGORIES_UPDATED_EVENT } from "@/lib/catalog-storage";
import { BUILTIN_CATEGORIES, Category, getAllCategories } from "@/lib/categories";
import { fetchStorefrontCatalog, type CatalogClient } from "@/lib/marketplace/catalog-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

export type CatalogState = {
  products: LiveProduct[];
  /** false until the first load finished (success or failure) */
  ready: boolean;
  /** set when the database could not be read; products is then empty (never the local demo data) */
  error: string | null;
  source: "db" | "local";
  reload: () => void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Database mode (Supabase configured): products come ONLY from the database; localStorage/sample data is not read
 * or mixed in. Demo mode: the bundled sample catalog only.
 * The hook re-reads the database when an admin write dispatches CATALOG_UPDATED_EVENT; a newer load always wins over an older, slower one.
 */
function useDbCatalog(productId?: string): CatalogState {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<Omit<CatalogState, "reload">>({ products: [], ready: false, error: null, source: "db" });
  const reload = useCallback(() => setTick((t) => t + 1), []);
  /** true when the next load was triggered by an admin write: keep showing the current products instead of blanking them */
  const silent = useRef(false);

  // An admin mutation (same tab) announces itself with CATALOG_UPDATED_EVENT: re-read the database.
  useEffect(() => {
    const onUpdated = () => { silent.current = true; setTick((t) => t + 1); };
    window.addEventListener(CATALOG_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(CATALOG_UPDATED_EVENT, onUpdated);
  }, []);

  useEffect(() => {
    let active = true;
    // a malformed id can never exist in the DB: answer "not found" without a request (also avoids a 22P02 error)
    if (productId !== undefined && !UUID.test(productId)) {
      setState({ products: [], ready: true, error: null, source: "db" });
      return;
    }
    const quiet = silent.current;
    silent.current = false;
    if (!quiet) setState((s) => ({ ...s, ready: false, error: null }));
    const sb = getSupabase() as unknown as CatalogClient | null;
    if (!sb) {
      setState({ products: [], ready: true, error: "اتصال به سرور پیکربندی نشده است.", source: "db" });
      return;
    }
    void fetchStorefrontCatalog(sb, { productId }).then((r) => {
      if (!active) return;
      setState(r.ok ? { products: r.products, ready: true, error: null, source: "db" } : { products: [], ready: true, error: r.message, source: "db" });
    });
    return () => {
      active = false;
    };
  }, [productId, tick]);

  return { ...state, reload };
}

function useLocalCatalog(includeDrafts: boolean): CatalogState {
  const [state, setState] = useState<{ products: LiveProduct[]; ready: boolean }>({ products: seedProducts, ready: false });
  useEffect(() => {
    const sync = () => setState({ products: getAllProducts(includeDrafts), ready: true });
    sync();
    window.addEventListener(CATALOG_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CATALOG_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [includeDrafts]);
  return { ...state, error: null, source: "local", reload: () => {} };
}

// The mode is fixed at build time (NEXT_PUBLIC_* is inlined), so choosing the hook here never changes between renders.
export function useLiveCatalog(includeDrafts = false): CatalogState {
  return isSupabaseConfigured() ? useDbCatalog() : useLocalCatalog(includeDrafts); // eslint-disable-line react-hooks/rules-of-hooks
}

export function useLiveProduct(
  id: string,
  includeDrafts = false
): { product?: LiveProduct; ready: boolean; error: string | null; reload: () => void } {
  const db = isSupabaseConfigured();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const state = db ? useDbCatalog(id || "") : useLocalCatalog(includeDrafts);
  return { product: state.products.find((p) => p.id === id), ready: state.ready, error: state.error, reload: state.reload };
}

export function useCategories(): { categories: Category[]; ready: boolean } {
  const [state, setState] = useState<{ categories: Category[]; ready: boolean }>({
    categories: BUILTIN_CATEGORIES,
    ready: false,
  });

  useEffect(() => {
    const sync = () => setState({ categories: getAllCategories(), ready: true });
    sync();
    window.addEventListener(CATEGORIES_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CATEGORIES_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return state;
}
