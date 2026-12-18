import type { LiveProduct } from "@/data/products";
import { tomanToIrr, toman } from "@/lib/money";
import { fetchStorefrontCatalog, type CatalogClient } from "./catalog-client";
import { hasSearchCriteria, MAX_SEARCH_OFFSET, SEARCH_PAGE_SIZE, type SearchFilters } from "@/lib/search";

/**
 * Storefront search against the database.
 *
 * 1. RPC `search_storefront_products` decides WHICH products match (visibility rules are enforced inside it: active product,
 *    approved seller, active variant) and returns only ids + the total.
 * 2. The normal catalog query (`fetchStorefrontCatalog`) loads those ids with RLS-protected rows and the sellable-stock view,
 *    so a search result is exactly as safe as a catalog card: no quantity/reserved, no seller private data.
 * The whole catalog is never fetched and the client never filters visibility itself.
 */
export interface SearchRpcClient extends CatalogClient {
  rpc(fn: "search_storefront_products", args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export type SearchResult =
  | { ok: true; products: LiveProduct[]; total: number; offset: number }
  | { ok: false; kind: "network" | "denied" | "unknown"; message: string };

export async function searchStorefront(client: SearchRpcClient, f: SearchFilters, offset = 0, limit = SEARCH_PAGE_SIZE): Promise<SearchResult> {
  if (!hasSearchCriteria(f)) return { ok: true, products: [], total: 0, offset };
  try {
    const { data, error } = await client.rpc("search_storefront_products", {
      p_query: f.q || null,
      p_category: f.category || null,
      p_color: f.color || null,
      p_size: f.size || null,
      p_min_price: f.minPrice != null ? Number(tomanToIrr(toman(f.minPrice))) : null, // toman -> IRR, the single conversion
      p_max_price: f.maxPrice != null ? Number(tomanToIrr(toman(f.maxPrice))) : null,
      p_limit: limit,
      p_offset: Math.min(MAX_SEARCH_OFFSET, Math.max(0, Math.floor(Number.isFinite(offset) ? offset : 0))),
    });
    if (error) {
      const denied = error.code === "42501" || /permission denied/i.test(error.message);
      return { ok: false, kind: denied ? "denied" : "unknown", message: "جست‌وجو انجام نشد؛ دوباره تلاش کن." };
    }
    const rows = (Array.isArray(data) ? data : []).filter((r): r is { product_id?: unknown; total_count?: unknown } => !!r && typeof r === "object");
    const ids = rows.map((r) => r.product_id).filter((x): x is string => typeof x === "string");
    const total = rows.length ? Number(rows[0].total_count) || ids.length : 0;
    if (!ids.length) return { ok: true, products: [], total, offset };
    const cat = await fetchStorefrontCatalog(client, { productIds: ids });
    if (!cat.ok) return { ok: false, kind: cat.kind, message: "جست‌وجو انجام نشد؛ دوباره تلاش کن." };
    const byId = new Map(cat.products.map((p) => [p.id, p]));
    // keep the database's relevance order; a product that disappeared between the two calls is simply not shown
    return { ok: true, products: ids.map((id) => byId.get(id)).filter((p): p is LiveProduct => !!p), total, offset };
  } catch {
    return { ok: false, kind: "network", message: "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن." };
  }
}
