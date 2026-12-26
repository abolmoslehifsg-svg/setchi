import { getSupabase } from "@/lib/supabase/client";

/** The signed-in customer's own orders (RLS `orders_own` + `order_items_party`). Totals are IRR (rial) integers from the server. */
export type MyOrder = { id: string; code: string | null; status: string; totalIrr: number; createdAt: string; items: { title: string; quantity: number }[] };
export type MyOrdersResult = { ok: true; orders: MyOrder[] } | { ok: false; error: string };

export async function fetchMyOrders(userId: string, limit = 50): Promise<MyOrdersResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c: any = (() => { try { return getSupabase(); } catch { return null; } })();
  if (!c || !userId) return { ok: false, error: "برای دیدن سفارش‌ها وارد حساب شو." };
  try {
    const { data, error } = await c
      .from("orders")
      .select("id,order_code,status,grand_total,created_at,order_items(product_title_fa,quantity)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { ok: false, error: "بارگذاری سفارش‌ها انجام نشد." };
    type Row = { id: string; order_code: string | null; status: string; grand_total: number | string; created_at: string; order_items?: { product_title_fa: string; quantity: number }[] };
    return {
      ok: true,
      orders: ((data || []) as Row[]).map((r) => ({
        id: r.id, code: r.order_code, status: r.status, totalIrr: Number(r.grand_total), createdAt: r.created_at,
        items: (r.order_items || []).map((i) => ({ title: i.product_title_fa, quantity: i.quantity })),
      })),
    };
  } catch { return { ok: false, error: "ارتباط با سرور برقرار نشد." }; }
}
