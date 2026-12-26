"use client";

import { getSupabase } from "./supabase/client";

/**
 * Signed-in customer data in Supabase: favourite outfits (user_outfit_favorites), favourite products (wishlists),
 * saved looks (user_saved_looks). Row-level security restricts every row to auth.uid(); the explicit user_id filters
 * below are defence in depth, not the access control. Every function returns the database's answer — no local fallback.
 */
export type AcctResult<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): AcctResult<T> => ({ ok: false, error });
const NO_DB = "اتصال به حساب برقرار نیست.";
const NET = "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isDbProductId = (id: string) => UUID.test(id);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => { try { return getSupabase(); } catch { return null; } };

export type Favorites = { outfits: string[]; products: string[] };

export async function loadFavorites(userId: string): Promise<AcctResult<Favorites>> {
  const c = db();
  if (!c || !userId) return fail(NO_DB);
  try {
    const [o, p] = await Promise.all([
      c.from("user_outfit_favorites").select("outfit_id").eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
      c.from("wishlists").select("product_id").eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
    ]);
    if (o.error || p.error) return fail("بارگذاری علاقه‌مندی‌ها انجام نشد.");
    return { ok: true, value: { outfits: (o.data || []).map((r: { outfit_id: string }) => r.outfit_id), products: (p.data || []).map((r: { product_id: string }) => r.product_id) } };
  } catch { return fail(NET); }
}

export async function setOutfitFavorite(userId: string, outfitId: string, on: boolean): Promise<AcctResult<true>> {
  const c = db();
  if (!c || !userId) return fail("برای ذخیرهٔ علاقه‌مندی‌ها وارد حساب شو.");
  try {
    const { error } = on
      ? await c.from("user_outfit_favorites").upsert({ user_id: userId, outfit_id: outfitId }, { onConflict: "user_id,outfit_id", ignoreDuplicates: true })
      : await c.from("user_outfit_favorites").delete().eq("user_id", userId).eq("outfit_id", outfitId);
    return error ? fail("ذخیره انجام نشد.") : { ok: true, value: true };
  } catch { return fail(NET); }
}

export async function setProductFavorite(userId: string, productId: string, on: boolean): Promise<AcctResult<true>> {
  const c = db();
  if (!c || !userId) return fail("برای ذخیرهٔ علاقه‌مندی‌ها وارد حساب شو.");
  if (!isDbProductId(productId)) return fail("این محصول در فروشگاه ثبت‌شده نیست و نمی‌توان آن را ذخیره کرد.");
  try {
    const { error } = on
      ? await c.from("wishlists").upsert({ user_id: userId, product_id: productId }, { onConflict: "user_id,product_id", ignoreDuplicates: true })
      : await c.from("wishlists").delete().eq("user_id", userId).eq("product_id", productId);
    return error ? fail("ذخیره انجام نشد.") : { ok: true, value: true };
  } catch { return fail(NET); }
}

export type RemoteLook = { id: string; outfitId: string; titleFa: string; image: string; productIds: string[]; totalPrice: number; savedAt: number; note?: string };
type LookRow = { id: string; outfit_id: string; product_ids: string[]; data: { titleFa?: string; image?: string; totalPrice?: number; note?: string }; created_at: string };
const toLook = (r: LookRow): RemoteLook => ({
  id: r.id, outfitId: r.outfit_id, productIds: r.product_ids || [], titleFa: r.data?.titleFa || "", image: r.data?.image || "",
  totalPrice: Number(r.data?.totalPrice) || 0, savedAt: Date.parse(r.created_at) || 0, note: r.data?.note,
});
const LOOK_COLS = "id,outfit_id,product_ids,data,created_at";

export async function loadLooks(userId: string): Promise<AcctResult<RemoteLook[]>> {
  const c = db();
  if (!c || !userId) return fail(NO_DB);
  try {
    const { data, error } = await c.from("user_saved_looks").select(LOOK_COLS).eq("user_id", userId).order("created_at", { ascending: false }).limit(80);
    return error ? fail("بارگذاری لوک‌ها انجام نشد.") : { ok: true, value: ((data || []) as LookRow[]).map(toLook) };
  } catch { return fail(NET); }
}

export async function saveLook(userId: string, look: Omit<RemoteLook, "id" | "savedAt">): Promise<AcctResult<RemoteLook>> {
  const c = db();
  if (!c || !userId) return fail("برای ذخیرهٔ لوک وارد حساب شو.");
  const image = /^(https:\/\/|\/)/.test(look.image) ? look.image : ""; // never persist inline blobs in the account row
  try {
    const { data, error } = await c.from("user_saved_looks")
      .insert({ user_id: userId, outfit_id: look.outfitId, product_ids: look.productIds, data: { titleFa: look.titleFa.slice(0, 200), image, totalPrice: look.totalPrice, ...(look.note ? { note: look.note.slice(0, 500) } : {}) } })
      .select(LOOK_COLS).single();
    if (error) return fail(error.code === "23505" ? "این لوک قبلاً ذخیره شده است." : "ذخیرهٔ لوک انجام نشد.");
    return { ok: true, value: toLook(data as LookRow) };
  } catch { return fail(NET); }
}

export async function removeLook(userId: string, id: string): Promise<AcctResult<true>> {
  const c = db();
  if (!c || !userId) return fail(NO_DB);
  try {
    const { data, error } = await c.from("user_saved_looks").delete().eq("user_id", userId).eq("id", id).select("id");
    if (error) return fail("حذف انجام نشد.");
    if (!Array.isArray(data) || data.length === 0) return fail("لوک پیدا نشد.");
    return { ok: true, value: true };
  } catch { return fail(NET); }
}

/* ───────────── Order tracking & refunds (RPCs in migration 20261233; every row is limited to auth.uid() in the database) ───────────── */
export type TrackingRow = { seller: string | null; status: string; carrier: string | null; tracking_code: string | null; shipped_at: string | null; delivered_at: string | null };
export type MyRefund = { id: string; order_id: string; status: "requested" | "approved" | "rejected" | "refunded"; amount: number | string; reason: string | null; created_at: string };

export async function loadOrderTracking(orderId: string): Promise<AcctResult<TrackingRow[]>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { data, error } = await c.rpc("my_order_tracking", { p_order_id: orderId });
    if (error) return fail(error.message || NET);
    return { ok: true, value: Array.isArray(data) ? (data as TrackingRow[]) : [] };
  } catch { return fail(NET); }
}
export async function loadMyRefunds(): Promise<AcctResult<MyRefund[]>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { data, error } = await c.rpc("my_refunds");
    if (error) return fail(error.message || NET);
    return { ok: true, value: Array.isArray(data) ? (data as MyRefund[]) : [] };
  } catch { return fail(NET); }
}
/** amountIrr in rials. The database re-validates ownership, order state and the cumulative limit. */
export async function requestRefund(orderId: string, amountIrr: number, reason: string): Promise<AcctResult<string>> {
  const c = db(); if (!c) return fail(NO_DB);
  if (!Number.isFinite(amountIrr) || amountIrr <= 0) return fail("مبلغ نامعتبر است.");
  if (reason.trim().length < 3) return fail("دلیل درخواست را بنویس.");
  try {
    const { data, error } = await c.rpc("request_refund", { p_order_id: orderId, p_amount: Math.round(amountIrr), p_reason: reason.trim() });
    if (error) return fail(error.message || NET);
    return { ok: true, value: String(data) };
  } catch { return fail(NET); }
}

/* ───────────── Saved addresses (table `addresses`; trigger addresses_guard enforces limits/format/single default) ───────────── */
export type SavedAddress = { id: string; title: string | null; full_name: string; phone: string; province: string | null; city: string; address_line: string; postal_code: string | null; is_default: boolean };
export type AddressInput = Omit<SavedAddress, "id">;
const ADDR_COLS = "id,title,full_name,phone,province,city,address_line,postal_code,is_default";

export async function loadAddresses(userId: string): Promise<AcctResult<SavedAddress[]>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { data, error } = await c.from("addresses").select(ADDR_COLS).eq("user_id", userId).order("is_default", { ascending: false }).order("created_at", { ascending: false });
    if (error) return fail(error.message || NET);
    return { ok: true, value: (data ?? []) as SavedAddress[] };
  } catch { return fail(NET); }
}
export async function saveAddress(userId: string, a: AddressInput, id?: string): Promise<AcctResult<SavedAddress>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const q = id
      ? c.from("addresses").update(a).eq("id", id).eq("user_id", userId)
      : c.from("addresses").insert({ ...a, user_id: userId });
    const { data, error } = await q.select(ADDR_COLS).single();
    if (error || !data) return fail(error?.message || NET);
    return { ok: true, value: data as SavedAddress };
  } catch { return fail(NET); }
}
export async function deleteAddress(userId: string, id: string): Promise<AcctResult<true>> {
  const c = db(); if (!c) return fail(NO_DB);
  try {
    const { error } = await c.from("addresses").delete().eq("id", id).eq("user_id", userId);
    if (error) return fail(error.message || NET);
    return { ok: true, value: true };
  } catch { return fail(NET); }
}
