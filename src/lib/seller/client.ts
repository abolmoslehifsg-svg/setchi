import { IMAGE_BUCKET, IMAGE_TYPES, adminFail, type AdminFailure } from "@/lib/admin-products-model";
import { buildSellerPayload, validateSellerForm, type SellerForm } from "./model";

/**
 * Seller Center data access. Every read/write is ONE call to a database function that derives the seller from auth.uid()
 * (see supabase/migrations/20261227_seller_system.sql); nothing here trusts the browser for identity, role or ownership,
 * and nothing is stored in localStorage. Images go to Storage under `sellers/<seller id>/` (the only folder the policies allow).
 */

type DbError = { message: string; code?: string; status?: number } | null;
type Res = PromiseLike<{ data: unknown; error: DbError }>;
export interface SellerClient {
  rpc(fn: string, args?: Record<string, unknown>): Res;
  from(table: string): {
    select(cols: string): Res & { order(col: string): Res };
    update(values: Record<string, unknown>): { eq(col: string, v: string): PromiseLike<{ error: DbError }> };
  };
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

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const uuid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** Maps PostgREST/Postgres errors to a seller-facing message. Server texts for 22023/23xxx/P0002 are Persian and safe to show. */
export function mapSellerError(e: { message?: string; code?: string; status?: number } | null | undefined): AdminFailure {
  const m = e?.message ?? "";
  const code = e?.code ?? "";
  if (/approved seller account required/i.test(m)) return adminFail("forbidden", "حساب فروشنده‌ی تأییدشده لازم است.");
  if (code === "PGRST301" || e?.status === 401 || /jwt (expired|invalid)|not authenticated/i.test(m)) return adminFail("session", "نشست منقضی شده؛ دوباره وارد شو.");
  if (code === "42501" || /permission denied|row-level security/i.test(m)) return adminFail("forbidden", "اجازه‌ی این کار را نداری.");
  if (code === "22023" || code === "23514") return adminFail("validation", m || "اطلاعات نامعتبر است.");
  if (code === "23505") return adminFail("conflict", /sku/i.test(m) ? "این SKU قبلاً استفاده شده است." : m || "این مقدار تکراری است.");
  if (code === "23503") return adminFail("blocked", "این عملیات به‌خاطر وابستگی‌ها ممکن نیست.");
  if (code === "P0002") return adminFail("notfound", m || "پیدا نشد.");
  if (/fetch|network|timeout|failed to|load failed/i.test(m)) return adminFail("network", "ارتباط با سرور برقرار نشد؛ نتیجه‌ی عملیات نامعلوم است — لیست را تازه کن و در صورت نیاز دوباره تلاش کن.", true);
  return adminFail("unknown", "عملیات ناموفق بود؛ دوباره تلاش کن.", true);
}

const NOT_CONFIGURED = adminFail("unconfigured", "اتصال به Supabase پیکربندی نشده است.");

async function call<T>(client: SellerClient | null, fn: string, args: Record<string, unknown> = {}): Promise<Result<{ data: T }>> {
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc(fn, args);
    if (error) return mapSellerError(error);
    return { ok: true, data: data as T };
  } catch (e) {
    return mapSellerError({ message: e instanceof Error ? e.message : String(e) });
  }
}

// ---------- types of the RPC results ----------
export type ProductRow = { id: string; title_fa: string; status: string; review_note: string | null; updated_at: string; category_fa: string | null; image_url: string | null; min_price: number | null; stock: number };
export type ProductPage = { total: number; rows: ProductRow[] };
export type OrderItem = { title_fa: string; size: string; color: string; quantity: number; unit_price: number; line_total: number };
export type OrderRow = { id: string; order_code: string | null; created_at: string; status: string; order_status: string; items_subtotal: number; commission_pct: number; commission_amount: number; seller_net: number; items: OrderItem[]; shipment: { carrier: string | null; tracking_code: string | null; shipped_at: string | null } | null };
export type OrderPage = { total: number; rows: OrderRow[] };
export type Stats = {
  products: { total: number; draft: number; pending_review: number; active: number; inactive: number; rejected: number };
  inventory: { available_all: number; available_sellable: number; reserved: number };
  orders: { total: number; action_required: number; partially_refunded: number };
  sales: { gross_irr: number; commission_irr: number; net_irr: number; orders_counted: number };
  best_sellers: { product_id: string; title_fa: string; quantity: number; revenue_irr: number }[];
  low_stock: { product_id: string; title_fa: string; size: string; color: string; available: number }[];
  recent_orders: { id: string; order_code: string | null; created_at: string; status: string; items_subtotal: number }[];
};
export type ProductDetail = {
  id: string; title_fa: string; description_fa: string | null; status: string; review_note: string | null; category_slug: string | null;
  images: { url: string; storage_path: string }[];
  variants: { id: string; size: string; color: string; sku: string; price_irr: number; compare_at_price_irr: number | null; is_active: boolean; quantity: number; reserved: number }[];
};

export const getStats = (c: SellerClient | null) => call<Stats>(c, "seller_dashboard_stats");
export const listProducts = (c: SellerClient | null, q: { search?: string; status?: string; sort?: string; limit?: number; offset?: number }) =>
  call<ProductPage>(c, "seller_list_products", { p_search: q.search || null, p_status: q.status || null, p_sort: q.sort || "updated_desc", p_limit: q.limit ?? 20, p_offset: q.offset ?? 0 });
export const getProduct = (c: SellerClient | null, id: string) => call<ProductDetail>(c, "seller_get_product", { p_id: id });
export const deactivateProduct = (c: SellerClient | null, id: string) => call<{ status: string }>(c, "seller_set_product_inactive", { p_id: id });
export const listOrders = (c: SellerClient | null, q: { status?: string; limit?: number; offset?: number }) =>
  call<OrderPage>(c, "seller_list_orders", { p_status: q.status || null, p_limit: q.limit ?? 20, p_offset: q.offset ?? 0 });
export const setOrderStatus = (c: SellerClient | null, id: string, status: "accepted" | "preparing") =>
  call<null>(c, "seller_set_order_status", { p_seller_order_id: id, p_new_status: status });
export const shipOrder = (c: SellerClient | null, id: string, carrier: string, tracking: string) =>
  call<null>(c, "seller_ship_order", { p_seller_order_id: id, p_carrier: carrier, p_tracking_code: tracking });

export async function listCategories(c: SellerClient | null): Promise<Result<{ categories: { slug: string; name: string }[] }>> {
  if (!c) return NOT_CONFIGURED;
  try {
    const { data, error } = await c.from("categories").select("slug, name_fa").order("name_fa");
    if (error) return mapSellerError(error);
    return { ok: true, categories: ((data ?? []) as { slug: string; name_fa: string }[]).map((r) => ({ slug: r.slug, name: r.name_fa })) };
  } catch (e) {
    return mapSellerError({ message: e instanceof Error ? e.message : String(e) });
  }
}

export async function updateStore(c: SellerClient | null, sellerId: string, v: { shop_name: string; description: string; city: string; phone: string }): Promise<Result<object>> {
  if (!c) return NOT_CONFIGURED;
  if (v.shop_name.trim().length < 2 || v.shop_name.trim().length > 80) return adminFail("validation", "نام فروشگاه باید ۲ تا ۸۰ نویسه باشد.");
  if (v.description.length > 1000) return adminFail("validation", "توضیحات فروشگاه حداکثر ۱۰۰۰ نویسه است.");
  try {
    // phone is write-only for clients (column grants hide it): only send it when the seller typed a new one, never blank it by accident.
    const patch: Record<string, string | null> = { shop_name: v.shop_name.trim(), description: v.description.trim() || null, city: v.city.trim() || null };
    if (v.phone.trim()) patch.phone = v.phone.trim();
    const { error } = await c.from("sellers").update(patch).eq("id", sellerId);
    return error ? mapSellerError(error) : { ok: true };
  } catch (e) {
    return mapSellerError({ message: e instanceof Error ? e.message : String(e) });
  }
}

async function removeObjects(c: SellerClient, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  try {
    const { error } = await c.storage.from(IMAGE_BUCKET).remove(paths);
    return error ? paths : [];
  } catch {
    return paths;
  }
}

const inFlight = new Set<string>();
export type SaveOutcome = { productId: string; created: boolean; status: string; needsReview: boolean; cleanupFailed: string[] };

/**
 * Upload new images FIRST (a product row never points at a missing object), then one RPC writes product + images + variants + stock.
 * On a definite RPC failure the files uploaded by this call are removed; when the outcome is unknown (network) they are kept,
 * so a committed save can never lose its images. A second click while a save is running is refused (no duplicates).
 */
export async function saveProduct(c: SellerClient | null, sellerId: string, form: SellerForm, submit: boolean): Promise<Result<SaveOutcome>> {
  if (!c) return NOT_CONFIGURED;
  const problem = validateSellerForm(form, submit);
  if (problem) return adminFail("validation", problem);
  const lock = form.id ?? "new";
  if (inFlight.has(lock)) return adminFail("busy", "ذخیره در حال انجام است.");
  inFlight.add(lock);
  const uploaded: string[] = [];
  try {
    const images: { url: string; storage_path: string }[] = [];
    for (const img of form.images) {
      if (img.kind === "existing") { images.push({ url: img.url, storage_path: img.storagePath }); continue; }
      if (!(IMAGE_TYPES as readonly string[]).includes(img.mime)) return adminFail("validation", "فقط تصویر JPG، PNG یا WebP مجاز است.");
      const path = `sellers/${sellerId}/${uuid()}.${EXT[img.mime]}`;
      let up: { error: DbError };
      try { up = await c.storage.from(IMAGE_BUCKET).upload(path, img.blob, { contentType: img.mime, upsert: false }); }
      catch (e) { up = { error: { message: e instanceof Error ? e.message : String(e) } }; }
      if (up.error) {
        await removeObjects(c, [...uploaded, path]);
        return adminFail("storage", "آپلود تصویر ناموفق بود؛ محصول ذخیره نشد.", true);
      }
      uploaded.push(path);
      images.push({ url: c.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl, storage_path: path });
    }
    let res: { data: unknown; error: DbError };
    try { res = await c.rpc("seller_save_product", { p_product: buildSellerPayload(form, images, submit) }); }
    catch (e) { res = { data: null, error: { message: e instanceof Error ? e.message : String(e) } }; }
    if (res.error) {
      const f = mapSellerError(res.error);
      if (f.kind !== "network") await removeObjects(c, uploaded);
      return f;
    }
    const d = (res.data ?? {}) as { product_id?: string; created?: boolean; status?: string; needs_review?: boolean; removed_image_paths?: string[] };
    if (!d.product_id) return adminFail("unknown", "پاسخ سرور نامعتبر بود؛ لیست را تازه کن.", true);
    const cleanupFailed = await removeObjects(c, Array.isArray(d.removed_image_paths) ? d.removed_image_paths : []);
    return { ok: true, productId: d.product_id, created: d.created === true, status: String(d.status ?? ""), needsReview: d.needs_review === true, cleanupFailed };
  } finally {
    inFlight.delete(lock);
  }
}
