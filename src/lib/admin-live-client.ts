import { adminFail, mapAdminError, type AdminFailure } from "@/lib/admin-products-model";

/**
 * Admin dashboard / sellers / orders / team against Supabase (RPCs from 20261231_admin_supabase_integration.sql).
 * Every function returns the database's confirmed answer or a failure — there is no local fallback and no optimistic success.
 * Authorization is enforced in PostgreSQL (_cms_guard / super_admin check), not here.
 */
export interface LiveClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string; status?: number } | null }>;
}
export type Live<T> = { ok: true; data: T } | AdminFailure;

const NOT_CONFIGURED = adminFail("unconfigured", "اتصال به Supabase پیکربندی نشده است؛ این بخش بدون دیتابیس کار نمی‌کند.");

export async function call<T>(c: LiveClient | null, fn: string, args: Record<string, unknown> = {}): Promise<Live<T>> {
  if (!c) return NOT_CONFIGURED;
  try {
    const { data, error } = await c.rpc(fn, args);
    if (error) return mapAdminError(error);
    if (data == null) return adminFail("unknown", "پاسخ خالی از سرور؛ نتیجه تأیید نشد.", true);
    return { ok: true, data: data as T };
  } catch (e) {
    return mapAdminError({ message: e instanceof Error ? e.message : String(e) });
  }
}

export type DashboardStats = {
  products: { total: number; active: number };
  sellers: { approved: number; pending: number };
  orders: { total: number; pending_payment: number; paid_count: number; revenue_irr: number | string };
  inventory_units: number | string;
  visits: { today: number; last24h: number; last7d: number; last30d: number };
  recent_orders: { id: string; order_code: string | null; status: string; grand_total: number | string; created_at: string }[];
  top_products: { title: string; qty: number; total: number | string }[];
};
export const fetchDashboardStats = (c: LiveClient | null) => call<DashboardStats>(c, "admin_dashboard_stats");

export type SellerRow = { id: string; shop_name: string; slug: string; status: string; commission_pct: number | string; city: string | null; phone: string | null; created_at: string; product_count: number };
export const listSellers = (c: LiveClient | null, status: string | null = null) => call<SellerRow[]>(c, "admin_list_sellers", { p_status: status });
export const setSellerStatus = (c: LiveClient | null, id: string, status: string, commission: number | null = null) =>
  call<{ id: string; status: string }>(c, "admin_set_seller_status", { p_id: id, p_status: status, p_commission: commission });

export type OrderRow = { id: string; order_code: string | null; status: string; grand_total: number | string; created_at: string; customer: string | null; item_count: number; seller_count: number };
export const listOrders = (c: LiveClient | null, status: string | null = null, limit = 30, offset = 0) =>
  call<{ total: number; orders: OrderRow[] }>(c, "admin_list_orders", { p_status: status, p_limit: limit, p_offset: offset });

export type TeamRow = { id: string; role: string; display_name: string | null; email: string | null; is_banned: boolean; created_at: string };
export const listTeam = (c: LiveClient | null) => call<TeamRow[]>(c, "admin_list_team");
export const setUserRole = (c: LiveClient | null, userId: string, role: string) => call<{ id: string; role: string }>(c, "admin_set_user_role", { p_user: userId, p_role: role });

/** Public, best-effort visit ping (one row per anonymous random id per day). Never throws; returns whether it was sent. */
export async function recordRemoteVisit(c: LiveClient | null, visitorId: string): Promise<boolean> {
  if (!c) return false;
  try { return !(await c.rpc("record_visit", { p_visitor: visitorId })).error; } catch { return false; }
}
