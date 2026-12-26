"use client";

import type { CartItem } from "@/context/CartContext";
import { fetchStorefrontCatalog, type CatalogClient } from "@/lib/marketplace/catalog-client";
import { MAX_LINE_QUANTITY } from "@/lib/cart-rules";
import { getSupabase } from "./supabase/client";

/**
 * Signed-in cart persistence (tables carts / cart_items through public.replace_my_cart). Only (variant, quantity) is stored:
 * names, images, prices and stock are rebuilt from the live catalog, so a stale price can never come back from the account.
 * Lines without a database variant (demo items) are not persisted. create_order stays the only price authority.
 */
export type CartSyncResult<T> = { ok: true; value: T } | { ok: false; error: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => { try { return getSupabase(); } catch { return null; } };

export async function pushCart(items: CartItem[]): Promise<CartSyncResult<number>> {
  const c = db();
  if (!c) return { ok: false, error: "اتصال به حساب برقرار نیست." };
  const lines = items.filter((i) => !!i.variantId).map((i) => ({ variant_id: i.variantId, quantity: Math.min(MAX_LINE_QUANTITY, Math.max(1, Math.floor(i.quantity))) }));
  try {
    const { data, error } = await c.rpc("replace_my_cart", { p_items: lines });
    return error ? { ok: false, error: "ذخیرهٔ سبد در حساب انجام نشد." } : { ok: true, value: Number(data) || 0 };
  } catch { return { ok: false, error: "ارتباط با سرور برقرار نشد." }; }
}

export async function pullCart(): Promise<CartSyncResult<CartItem[]>> {
  const c = db();
  if (!c) return { ok: false, error: "اتصال به حساب برقرار نیست." };
  try {
    const { data, error } = await c.from("cart_items").select("variant_id,quantity,product_variants(product_id)");
    if (error) return { ok: false, error: "بارگذاری سبد از حساب انجام نشد." };
    type Row = { variant_id: string; quantity: number; product_variants: { product_id: string } | { product_id: string }[] | null };
    const rows = ((data || []) as Row[]).map((r) => ({ variantId: r.variant_id, quantity: r.quantity, productId: (Array.isArray(r.product_variants) ? r.product_variants[0] : r.product_variants)?.product_id }));
    const productIds = [...new Set(rows.map((r) => r.productId).filter((x): x is string => !!x))];
    if (!productIds.length) return { ok: true, value: [] };
    const cat = await fetchStorefrontCatalog(c as CatalogClient, { productIds });
    if (!cat.ok) return { ok: false, error: cat.message };
    const out: CartItem[] = [];
    for (const r of rows) {
      const p = cat.products.find((x) => x.id === r.productId);
      const v = p?.variants?.find((x) => x.id === r.variantId);
      if (!p || !v || v.available < 1) continue; // no longer sellable: not restored
      out.push({ productId: p.id, nameFa: p.nameFa, price: v.price, image: p.images[0], size: v.size, color: v.color, quantity: Math.min(r.quantity, v.available, MAX_LINE_QUANTITY), stock: v.available, variantId: v.id });
    }
    return { ok: true, value: out };
  } catch { return { ok: false, error: "ارتباط با سرور برقرار نشد." }; }
}
