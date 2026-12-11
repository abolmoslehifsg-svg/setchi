"use client";

import { getSupabase } from "@/lib/supabase/client";
import { MARKETPLACE } from "./config";
import type { Seller } from "./types";

export async function registerSeller(input: {
  ownerId: string;
  shopName: string;
  slug: string;
  phone?: string;
  city?: string;
  description?: string;
}) {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase پیکربندی نشده");
  const { data, error } = await sb
    .from("sellers")
    .insert({
      owner_id: input.ownerId,
      shop_name: input.shopName,
      slug: input.slug,
      phone: input.phone || null,
      city: input.city || null,
      description: input.description || null,
      status: "pending",
      commission_pct: MARKETPLACE.defaultCommissionPct,
    })
    .select("*")
    .single();
  if (error) throw error;

  const { error: roleErr } = await sb.rpc("claim_seller_role");
  if (roleErr) {
    throw new Error(
      `فروشگاه ثبت شد اما نقش پروفایل به‌روز نشد: ${roleErr.message}`
    );
  }
  return data as Seller;
}

export async function getMySeller(): Promise<Seller | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data: user } = await sb.auth.getUser();
  if (!user.user) return null;
  const { data } = await sb
    .from("sellers")
    .select("*")
    .eq("owner_id", user.user.id)
    .maybeSingle();
  return data as Seller | null;
}
