import {
  ADMIN_PRODUCT_SELECT, IMAGE_BUCKET, IMAGE_TYPES, adminFail, buildSavePayload, deterministicUuid, isUuid, mapAdminError, mapAdminProducts,
  toProductInput, validateProductInput, type AdminFailure, type AdminProduct, type ProductInput, type UiStatus, uiToDbStatus,
} from "@/lib/admin-products-model";
import { csvKey, type CsvProductRow } from "@/lib/admin-csv";
import { NO_COLOR, NO_SIZE } from "@/lib/variants";

/**
 * Admin product management against Supabase — the ONLY place the admin UI writes products.
 *
 * - Every write is ONE call to a SECURITY DEFINER RPC (`admin_save_product`, `admin_set_product_status`, `admin_delete_product`,
 *   `admin_bulk_price`) that checks `profiles.role` in PostgreSQL and writes all tables in one transaction.
 * - Nothing here reads or writes localStorage, and there is no fallback when the client is missing: the caller gets an
 *   `unconfigured` failure instead of a silent local write.
 * - Images: uploaded to Storage BEFORE the RPC (a product row never points at a missing object); on RPC failure the objects
 *   uploaded by THIS call are removed; after a committed save the objects the RPC reports as removed are deleted.
 *   When the outcome of the RPC is unknown (network error) nothing is deleted, so a committed save can never lose its images.
 */

type DbError = { message: string; code?: string; status?: number } | null;
export interface AdminQuery extends PromiseLike<{ data: unknown; error: DbError }> {
  order(col: string, opts?: { ascending?: boolean }): AdminQuery;
}
export interface AdminClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: DbError }>;
  from(table: string): { select(cols: string): AdminQuery };
  storage: {
    from(bucket: string): {
      upload(path: string, body: Blob, opts?: { contentType?: string; upsert?: boolean }): PromiseLike<{ data: unknown; error: DbError }>;
      remove(paths: string[]): PromiseLike<{ data: unknown; error: DbError }>;
      getPublicUrl(path: string): { data: { publicUrl: string } };
    };
  };
}

export type Ok<T> = { ok: true } & T;
export type Result<T> = Ok<T> | AdminFailure;

const NOT_CONFIGURED = adminFail("unconfigured", "اتصال به Supabase پیکربندی نشده است؛ مدیریت محصول بدون دیتابیس ممکن نیست.");
const unconfigured = () => NOT_CONFIGURED;

const toFailure = (e: unknown): AdminFailure =>
  mapAdminError(e && typeof e === "object" ? (e as { message?: string; code?: string; status?: number }) : { message: String(e) });

/** Products currently being saved (by id): a second click on the same product is refused instead of creating a duplicate. */
const inFlight = new Set<string>();

// ---------- reads ----------

export type SellerOption = { id: string; name: string; status: string };
export type CategoryOption = { id: string; slug: string; name: string };

export async function listAdminProducts(client: AdminClient | null): Promise<Result<{ products: AdminProduct[]; skipped: { productId: string; reason: string }[] }>> {
  if (!client) return unconfigured();
  try {
    const { data, error } = await client.from("products").select(ADMIN_PRODUCT_SELECT).order("created_at", { ascending: false });
    if (error) return toFailure(error);
    return { ok: true, ...mapAdminProducts(data) };
  } catch (e) {
    return toFailure(e);
  }
}

export async function listSellers(client: AdminClient | null): Promise<Result<{ sellers: SellerOption[] }>> {
  if (!client) return unconfigured();
  try {
    const { data, error } = await client.from("sellers").select("id,shop_name,status").order("shop_name", { ascending: true });
    if (error) return toFailure(error);
    const sellers = (Array.isArray(data) ? data : []).map((r: Record<string, unknown>) => ({ id: String(r.id), name: String(r.shop_name ?? ""), status: String(r.status ?? "") }));
    return { ok: true, sellers };
  } catch (e) {
    return toFailure(e);
  }
}

export async function listCategories(client: AdminClient | null): Promise<Result<{ categories: CategoryOption[] }>> {
  if (!client) return unconfigured();
  try {
    const { data, error } = await client.from("categories").select("id,slug,name_fa").order("sort_order", { ascending: true });
    if (error) return toFailure(error);
    const categories = (Array.isArray(data) ? data : []).map((r: Record<string, unknown>) => ({ id: String(r.id), slug: String(r.slug), name: String(r.name_fa ?? r.slug) }));
    return { ok: true, categories };
  } catch (e) {
    return toFailure(e);
  }
}

// ---------- images ----------

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
/** New product id (UUID). The admin form creates it BEFORE the first save request and reuses it for every retry. */
export const generateProductId = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : deterministicUuid(`${Date.now()}|${Math.random()}`));

async function removeObjects(client: AdminClient, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  try {
    const { error } = await client.storage.from(IMAGE_BUCKET).remove(paths);
    return error ? paths : [];
  } catch {
    return paths;
  }
}

// ---------- save ----------

export type SaveOutcome = {
  productId: string;
  created: boolean;
  status: string;
  deactivatedVariants: number;
  /** Storage objects that should have been deleted after the save but could not be (listed by admin_list_orphan_images) */
  cleanupFailed: string[];
};

/**
 * Creates or updates a product with its variants, stock and images.
 * `opts.newId` is for tests. The product id (client-generated for new products) is the idempotency key: re-submitting the same form
 * (double click, retry after a network error) updates the same row.
 */
export async function saveAdminProduct(client: AdminClient | null, input: ProductInput, opts: { newId?: () => string } = {}): Promise<Result<SaveOutcome>> {
  if (!client) return unconfigured();
  const problem = validateProductInput(input);
  if (problem) return adminFail("validation", problem);
  const id = input.id ?? (opts.newId ?? generateProductId)();
  if (!isUuid(id)) return adminFail("validation", "شناسه‌ی محصول نامعتبر است.");
  if (inFlight.has(id)) return adminFail("busy", "ذخیره‌ی این محصول در حال انجام است.");
  inFlight.add(id);
  const uploaded: string[] = [];
  try {
    const images: { url: string; storage_path?: string }[] = [];
    for (const img of input.images) {
      if (img.kind === "existing") {
        images.push(img.storagePath ? { url: img.url, storage_path: img.storagePath } : { url: img.url });
        continue;
      }
      if (!(IMAGE_TYPES as readonly string[]).includes(img.mime)) return adminFail("validation", "فقط تصویر JPG، PNG یا WebP مجاز است.");
      const path = `products/${id}/${generateProductId()}.${EXT[img.mime]}`;
      let up: { error: DbError };
      try {
        up = await client.storage.from(IMAGE_BUCKET).upload(path, img.blob, { contentType: img.mime, upsert: false });
      } catch (e) {
        up = { error: { message: e instanceof Error ? e.message : String(e) } };
      }
      if (up.error) {
        // object may or may not exist after an error: try to remove it too
        await removeObjects(client, [...uploaded, path]);
        const f = mapAdminError(up.error);
        return adminFail("storage", f.kind === "network" ? f.message : "آپلود تصویر ناموفق بود؛ محصول ذخیره نشد.", true);
      }
      uploaded.push(path);
      images.push({ url: client.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl, storage_path: path });
    }

    const payload = buildSavePayload(input, id, images);
    let res: { data: unknown; error: DbError };
    try {
      res = await client.rpc("admin_save_product", { p_product: payload });
    } catch (e) {
      res = { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
    }
    if (res.error) {
      const f = mapAdminError(res.error);
      // Unknown outcome (network): the transaction may have committed, so the new objects must stay.
      if (f.kind !== "network") await removeObjects(client, uploaded);
      return f;
    }
    const d = (res.data ?? {}) as { product_id?: string; created?: boolean; status?: string; removed_image_paths?: string[]; deactivated_variants?: number };
    if (!d.product_id) {
      return adminFail("unknown", "پاسخ سرور نامعتبر بود؛ لیست را تازه کن تا نتیجه را ببینی.", true);
    }
    const cleanupFailed = await removeObjects(client, Array.isArray(d.removed_image_paths) ? d.removed_image_paths : []);
    return { ok: true, productId: d.product_id, created: d.created === true, status: String(d.status ?? ""), deactivatedVariants: Number(d.deactivated_variants ?? 0), cleanupFailed };
  } finally {
    inFlight.delete(id);
  }
}

export async function setAdminProductStatus(client: AdminClient | null, productId: string, status: UiStatus): Promise<Result<{ status: string }>> {
  if (!client) return unconfigured();
  if (!isUuid(productId)) return adminFail("validation", "شناسه‌ی محصول نامعتبر است.");
  try {
    const { data, error } = await client.rpc("admin_set_product_status", { p_id: productId, p_status: uiToDbStatus(status) });
    if (error) return toFailure(error);
    return { ok: true, status: String((data as { status?: string } | null)?.status ?? uiToDbStatus(status)) };
  } catch (e) {
    return toFailure(e);
  }
}

export type DeleteOutcome = { result: "deleted" | "archived"; cleanupFailed: string[] };

/** Deletes a product that was never ordered; ARCHIVES one that has order history (status closed, variants hidden). */
export async function deleteAdminProduct(client: AdminClient | null, productId: string): Promise<Result<DeleteOutcome>> {
  if (!client) return unconfigured();
  if (!isUuid(productId)) return adminFail("validation", "شناسه‌ی محصول نامعتبر است.");
  try {
    const { data, error } = await client.rpc("admin_delete_product", { p_id: productId });
    if (error) return toFailure(error);
    const d = (data ?? {}) as { result?: string; removed_image_paths?: string[] };
    if (d.result !== "deleted" && d.result !== "archived") return adminFail("unknown", "پاسخ سرور نامعتبر بود؛ لیست را تازه کن.", true);
    const cleanupFailed = d.result === "deleted" ? await removeObjects(client, d.removed_image_paths ?? []) : [];
    return { ok: true, result: d.result, cleanupFailed };
  } catch (e) {
    return toFailure(e);
  }
}

export type BulkPriceMode = "discount" | "clear_discount" | "increase";
export async function bulkPrice(client: AdminClient | null, categorySlug: string | null, mode: BulkPriceMode, percent: number): Promise<Result<{ variantsChanged: number }>> {
  if (!client) return unconfigured();
  if (!Number.isFinite(percent) || percent < 0) return adminFail("validation", "درصد نامعتبر است.");
  if (mode === "discount" && percent > 90) return adminFail("validation", "حداکثر تخفیف ۹۰٪ است.");
  if (mode === "increase" && percent > 200) return adminFail("validation", "حداکثر افزایش ۲۰۰٪ است.");
  try {
    const { data, error } = await client.rpc("admin_bulk_price", { p_category_slug: categorySlug, p_mode: mode, p_percent: percent });
    if (error) return toFailure(error);
    return { ok: true, variantsChanged: Number((data as { variants_changed?: number } | null)?.variants_changed ?? 0) };
  } catch (e) {
    return toFailure(e);
  }
}

/** Storage objects in the product-images bucket that no product_images row references (cleanup candidates). */
export async function listOrphanImages(client: AdminClient | null): Promise<Result<{ paths: string[] }>> {
  if (!client) return unconfigured();
  try {
    const { data, error } = await client.rpc("admin_list_orphan_images", {});
    if (error) return toFailure(error);
    const rows = Array.isArray(data) ? data : [];
    return { ok: true, paths: rows.map((r) => (typeof r === "string" ? r : String((r as { name?: string }).name ?? ""))).filter(Boolean) };
  } catch (e) {
    return toFailure(e);
  }
}

// ---------- CSV import ----------

export type ImportReport = { added: number; updated: number; skipped: number; rejected: string[] };
const norm = (s: string) => s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Saves parsed CSV rows one by one through `admin_save_product` (each row is its own transaction; a failing row is reported, others continue).
 * Matching is stable across re-imports: the product id is derived from seller + (`id` column | name + category), so the same file never
 * creates duplicates. New products are DRAFTS with no images; existing ones only get price/stock/sizes/colours changed.
 * Aborts at the first authorization/session/network failure (every remaining row would fail the same way).
 */
export async function importProductRows(
  client: AdminClient | null, rows: CsvProductRow[], ctx: { sellerId: string; categories: CategoryOption[]; existing: AdminProduct[] },
): Promise<Result<ImportReport>> {
  if (!client) return unconfigured();
  if (!isUuid(ctx.sellerId)) return adminFail("validation", "فروشنده را انتخاب کن.");
  const byId = new Map(ctx.existing.map((p) => [p.id, p]));
  const report: ImportReport = { added: 0, updated: 0, skipped: 0, rejected: [] };
  for (const row of rows) {
    const at = `ردیف ${row.line}`;
    const cat = ctx.categories.find((c) => norm(c.slug) === norm(row.categoryText) || norm(c.name) === norm(row.categoryText));
    const id = row.fileId && isUuid(row.fileId) ? row.fileId : deterministicUuid(`${ctx.sellerId}|${row.fileId || csvKey(row.titleFa, cat?.slug ?? row.categoryText)}`);
    const cur = byId.get(id);
    let input: ProductInput;
    if (cur) {
      const base = toProductInput(cur);
      const sizes = row.sizes.length ? row.sizes : [...new Set(cur.variants.map((v) => v.size))];
      const colors = row.colors.length ? row.colors : [...new Set(cur.variants.map((v) => v.color))];
      const variants = sizes.flatMap((size) => colors.map((color) => {
        const ex = cur.variants.find((v) => v.size.toLowerCase() === size.toLowerCase() && v.color.toLowerCase() === color.toLowerCase());
        return { id: ex?.id, size, color, priceToman: row.priceToman, compareAtToman: null, quantity: row.stock ?? ex?.quantity ?? 0, active: ex?.active ?? true };
      }));
      const same = variants.length === cur.variants.length && variants.every((v) => {
        const ex = cur.variants.find((x) => x.id === v.id);
        return ex && ex.priceToman === v.priceToman && ex.quantity === v.quantity && ex.compareAtToman === null;
      });
      if (same) { report.skipped++; continue; }
      input = { ...base, variants };
    } else {
      const sizes = row.sizes.length ? row.sizes : [NO_SIZE];
      const colors = row.colors.length ? row.colors : [NO_COLOR];
      input = {
        id, sellerId: ctx.sellerId, categorySlug: cat?.slug ?? null, titleFa: row.titleFa, status: "draft", tags: [], images: [],
        variants: sizes.flatMap((size) => colors.map((color) => ({ size, color, priceToman: row.priceToman, quantity: row.stock ?? 0, active: true }))),
      };
    }
    const r = await saveAdminProduct(client, input);
    if (r.ok) { if (r.created) report.added++; else report.updated++; continue; }
    if (r.kind === "forbidden" || r.kind === "session" || r.kind === "network" || r.kind === "unconfigured") return r;
    report.rejected.push(`${at}: ${r.message}`);
  }
  return { ok: true, ...report };
}
