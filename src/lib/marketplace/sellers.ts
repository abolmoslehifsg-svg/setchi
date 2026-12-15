"use client";

import { getSupabase } from "@/lib/supabase/client";
import type { Seller } from "./types";

/** Public columns only — payout_info / legal_info / phone are not readable by clients (see supabase/rls.sql). */
const SELLER_COLUMNS =
  "id, owner_id, shop_name, slug, description, logo_url, banner_url, city, status, commission_pct";

/**
 * Registers the signed-in user's shop AND sets their profile role in one database transaction
 * (RPC `register_seller`): on any failure nothing is stored. The owner is always `auth.uid()`
 * on the server, so `ownerId` is accepted only for backwards compatibility and ignored.
 */
export async function registerSeller(input: {
  ownerId?: string;
  shopName: string;
  slug: string;
  phone?: string;
  city?: string;
  description?: string;
}) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase پیکربندی نشده");
  const { data, error } = await sb.rpc("register_seller", {
    p_shop_name: input.shopName,
    p_slug: input.slug,
    p_phone: input.phone || null,
    p_city: input.city || null,
    p_description: input.description || null,
  });
  if (error) {
    // 23505: either owner_id (one shop per user) or slug is already taken
    if (error.code === "23505") {
      throw new Error(
        `${error.message} ${error.details ?? ""}`.includes("slug")
          ? "این نام/آدرس فروشگاه قبلاً استفاده شده است."
          : "برای هر کاربر فقط یک فروشگاه مجاز است."
      );
    }
    throw new Error(`ثبت فروشگاه انجام نشد: ${error.message}`);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("ثبت فروشگاه انجام نشد: پاسخ خالی از سرور");
  return row as Seller;
}

export async function getMySeller(): Promise<Seller | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data: user } = await sb.auth.getUser();
  if (!user.user) return null;
  const { data, error } = await sb
    .from("sellers")
    .select(SELLER_COLUMNS)
    .eq("owner_id", user.user.id)
    .maybeSingle();
  if (error) throw error;
  return data as Seller | null;
}
