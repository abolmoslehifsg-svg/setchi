import { mapSellerError, type Result, type SellerClient } from "@/lib/seller/client";
import { adminFail } from "@/lib/admin-products-model";

/** Admin side of the review workflow. Authorization is enforced by `admin_review_product` (is_admin()) and RLS, not by this file. */
export type PendingProduct = { id: string; title_fa: string; description_fa: string | null; updated_at: string; seller_name: string | null; image_url: string | null };

type Reader = {
  from(t: string): { select(c: string): { eq(c: string, v: string): { order(c: string, o: { ascending: boolean }): { limit(n: number): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> } } } };
};

export async function listPendingProducts(c: SellerClient | null): Promise<Result<{ products: PendingProduct[] }>> {
  if (!c) return adminFail("unconfigured", "اتصال به Supabase پیکربندی نشده است.");
  try {
    const { data, error } = await (c as unknown as Reader)
      .from("products")
      .select("id, title_fa, description_fa, updated_at, sellers(shop_name), product_images(url, sort_order)")
      .eq("status", "pending_review")
      .order("updated_at", { ascending: true })
      .limit(100);
    if (error) return mapSellerError(error);
    type Row = { id: string; title_fa: string; description_fa: string | null; updated_at: string; sellers: { shop_name: string } | { shop_name: string }[] | null; product_images: { url: string; sort_order: number | null }[] | null };
    const products = ((data ?? []) as Row[]).map((r) => {
      const s = Array.isArray(r.sellers) ? r.sellers[0] : r.sellers;
      const img = [...(r.product_images ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0];
      return { id: r.id, title_fa: r.title_fa, description_fa: r.description_fa, updated_at: r.updated_at, seller_name: s?.shop_name ?? null, image_url: img?.url ?? null };
    });
    return { ok: true, products };
  } catch (e) {
    return mapSellerError({ message: e instanceof Error ? e.message : String(e) });
  }
}

export async function reviewProduct(c: SellerClient | null, id: string, approve: boolean, note: string): Promise<Result<object>> {
  if (!c) return adminFail("unconfigured", "اتصال به Supabase پیکربندی نشده است.");
  if (!approve && (note.trim().length < 1 || note.trim().length > 500)) return adminFail("validation", "برای رد کردن، دلیل (۱ تا ۵۰۰ نویسه) لازم است.");
  try {
    const { error } = await c.rpc("admin_review_product", { p_id: id, p_approve: approve, p_note: approve ? null : note.trim() });
    return error ? mapSellerError(error) : { ok: true };
  } catch (e) {
    return mapSellerError({ message: e instanceof Error ? e.message : String(e) });
  }
}
