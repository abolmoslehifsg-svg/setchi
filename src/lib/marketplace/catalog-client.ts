import type { LiveProduct, StorefrontVariant } from "@/data/products";
import { FALLBACK_IMAGE } from "@/data/products";
import { irrToToman, parseIrr } from "@/lib/money";
import { NO_COLOR, NO_SIZE } from "@/lib/variants";

/**
 * Storefront catalog from the database.
 *
 * What is DB truth here: product visibility (RLS + `status='active'` + approved seller), variant ids,
 * variant prices (IRR -> toman exactly once, here), per-variant sellable stock.
 * Stock comes ONLY from the narrow view `storefront_stock(variant_id, product_id, available)`: the browser never
 * reads (and this module never uses) `inventory.quantity` / `inventory.reserved`.
 * What is display-only: titles/descriptions/images/tags/category labels.
 * Nothing in this module reads localStorage or the bundled sample catalog; the two are never mixed.
 */

type DbError = { message: string; code?: string } | null;

/** Minimal slice of the PostgREST query builder (lets tests inject a fake). */
export interface CatalogQuery extends PromiseLike<{ data: unknown; error: DbError }> {
  eq(col: string, value: string): CatalogQuery;
  in?(col: string, values: string[]): CatalogQuery;
  order(col: string, opts?: { ascending?: boolean }): CatalogQuery;
}
export interface CatalogClient {
  from(table: "products" | "storefront_stock"): { select(cols: string): CatalogQuery };
}

/**
 * Embedded select: product + category + brand + approved seller (inner join) + images + variants.
 * The seller embed is NOT aliased so the documented filter path `sellers.status` applies (an alias would make the
 * filter path depend on alias handling). Stock is fetched separately from `storefront_stock`.
 */
export const CATALOG_SELECT = [
  "id,title,title_fa,description,description_fa,tags,status,created_at",
  "category:categories(slug,name_fa)",
  "brand:brands(name,name_fa)",
  "sellers!inner(id,shop_name,slug,status)",
  "product_images(url,sort_order)",
  "product_variants(id,sku,size,color,price,is_active)",
].join(",");
export const STOCK_SELECT = "variant_id,product_id,available";

type Row = Record<string, unknown>;
const asArray = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : v && typeof v === "object" ? [v as Row] : []);
const asObject = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export type CatalogMapResult = { products: LiveProduct[]; skipped: { productId: string; reason: string }[] };

/** Maps embedded rows to the UI model. Anything that can not be shown/ordered exactly is skipped (fail closed). */
export function mapCatalogRows(rows: unknown, stockRows: unknown = []): CatalogMapResult {
  // variant uuid -> sellable amount (from the view). A variant with no row has NO stock (fail closed).
  const stockOf = new Map<string, number>();
  for (const r of asArray(stockRows)) {
    const n = Number(r.available);
    if (typeof r.variant_id === "string" && Number.isFinite(n)) stockOf.set(r.variant_id, Math.max(0, Math.floor(n)));
  }
  const products: LiveProduct[] = [];
  const skipped: CatalogMapResult["skipped"] = [];

  for (const row of asArray(rows)) {
    const id = str(row.id);
    if (!id) continue;
    if (row.status !== "active") { skipped.push({ productId: id, reason: "not active" }); continue; } // defence in depth; RLS already filters
    const seller = asObject(row.sellers ?? row.seller);
    if (!seller || seller.status !== "approved") { skipped.push({ productId: id, reason: "seller not approved" }); continue; }

    const variants: StorefrontVariant[] = [];
    for (const v of asArray(row.product_variants)) {
      if (v.is_active !== true) continue;
      try {
        const price = irrToToman(parseIrr(v.price as number | string)); // the single IRR -> toman conversion
        // zero-priced variants are not sellable (same rule as the database: price >= 1, create_order and search refuse them)
        if (price <= 0) { skipped.push({ productId: id, reason: `variant ${str(v.id)} has a zero price` }); continue; }
        const available = stockOf.get(str(v.id)) ?? 0;
        variants.push({ id: str(v.id), size: str(v.size) || NO_SIZE, color: str(v.color) || NO_COLOR, price, available });
      } catch {
        skipped.push({ productId: id, reason: `variant ${str(v.id)} has a price that is not a whole toman amount` });
      }
    }
    if (!variants.length) { skipped.push({ productId: id, reason: "no active variants" }); continue; }
    variants.sort((a, b) => a.price - b.price || a.size.localeCompare(b.size) || a.color.localeCompare(b.color));

    const uniq = (xs: string[]) => [...new Set(xs)];
    const images = asArray(row.product_images)
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
      .map((i) => str(i.url))
      .filter(Boolean);
    const category = asObject(row.category);
    const brand = asObject(row.brand);
    const stock = variants.reduce((n, v) => n + v.available, 0);

    products.push({
      id,
      name: str(row.title),
      nameFa: str(row.title_fa) || str(row.title),
      description: str(row.description),
      descriptionFa: str(row.description_fa) || str(row.description),
      category: str(category?.slug) || "other",
      categoryFa: str(category?.name_fa) || undefined,
      brandFa: str(brand?.name_fa) || str(brand?.name) || undefined,
      price: variants[0].price, // "from" price; the chosen variant's price is what the cart uses
      sizes: uniq(variants.map((v) => v.size).filter((s) => s !== NO_SIZE)),
      colors: uniq(variants.map((v) => v.color).filter((c) => c !== NO_COLOR)),
      images: images.length ? images : [FALLBACK_IMAGE],
      tags: Array.isArray(row.tags) ? (row.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
      inStock: stock >= 1,
      stock,
      status: "open",
      source: "db",
      variants,
      sellerName: str(seller.shop_name) || undefined,
    });
  }
  return { products, skipped };
}

export type CatalogFetchResult =
  | { ok: true; products: LiveProduct[]; skipped: CatalogMapResult["skipped"] }
  | { ok: false; kind: "network" | "denied" | "unknown"; message: string };

/** Fetches the active catalog (or one product) and its sellable stock. Visibility is decided by RLS plus the explicit filters. */
export async function fetchStorefrontCatalog(client: CatalogClient, opts: { productId?: string; productIds?: string[] } = {}): Promise<CatalogFetchResult> {
  try {
    let q = client
      .from("products")
      .select(CATALOG_SELECT)
      .eq("status", "active")
      .eq("sellers.status", "approved")
      .eq("product_variants.is_active", "true")
      .order("created_at", { ascending: false });
    let sq = client.from("storefront_stock").select(STOCK_SELECT);
    if (opts.productId) {
      q = q.eq("id", opts.productId);
      sq = sq.eq("product_id", opts.productId);
    } else if (opts.productIds) {
      if (!opts.productIds.length) return { ok: true, products: [], skipped: [] };
      if (!q.in || !sq.in) throw new Error("client has no in()");
      q = q.in("id", opts.productIds);
      sq = sq.in("product_id", opts.productIds);
    }
    const [{ data, error }, stock] = await Promise.all([q, sq]);
    const failure = error ?? stock.error;
    if (failure) {
      const denied = failure.code === "42501" || /permission denied|row-level security/i.test(failure.message);
      return { ok: false, kind: denied ? "denied" : "unknown", message: "خواندن کاتالوگ از سرور ممکن نشد." };
    }
    const { products, skipped } = mapCatalogRows(data, stock.data);
    return { ok: true, products, skipped };
  } catch {
    return { ok: false, kind: "network", message: "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن." };
  }
}
