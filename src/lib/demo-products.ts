import { getProductById, type LiveProduct } from "@/data/products";
import { isSupabaseConfigured } from "@/lib/supabase/client";

/**
 * Resolves an id against the BUNDLED SAMPLE catalog, and only in demo mode (Supabase not configured).
 * In database mode sample ids ("p1", …) are not real products: they must never produce prices, stock or
 * `/products/view/?id=p1` links, so this returns undefined and the UI shows its "product unavailable" state.
 */
export function getDemoProductById(id: string): LiveProduct | undefined {
  return isSupabaseConfigured() ? undefined : getProductById(id);
}
