import { isValidIranMobile, normalizeIranMobile } from "@/lib/phone";
import { MAX_LINE_QUANTITY } from "@/lib/cart-rules";

/** Minimal slice of the Supabase client we need (lets tests inject a client). */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
  from(table: string): {
    select(cols: string): {
      eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown; error: { message: string } | null }> };
    };
  };
}

export type OrderRequest = {
  customer: { name: string; phone: string; city: string; address: string };
  /** variantId is a product_variants.id (uuid). Prices are NEVER sent: the server prices every line. */
  lines: { variantId: string; quantity: number }[];
  note?: string;
  idempotencyKey: string;
};

export type OrderFailureKind = "validation" | "stock" | "unavailable" | "auth" | "network" | "conflict" | "unknown";
export type PlaceOrderResult =
  | { ok: true; orderId: string; code: string; subtotalIrr: number; shippingIrr: number; totalIrr: number }
  | { ok: false; kind: OrderFailureKind; message: string; retryable: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (kind: OrderFailureKind, message: string, retryable = false): PlaceOrderResult => ({ ok: false, kind, message, retryable });

/** Client-side pre-checks: fast feedback only. The database re-validates everything. */
export function validateOrderRequest(r: OrderRequest): string | null {
  if (!r.customer.name.trim()) return "نام را وارد کن.";
  if (!isValidIranMobile(r.customer.phone)) return "موبایل معتبر وارد کن.";
  if (!r.customer.city.trim()) return "شهر را وارد کن.";
  if (r.customer.address.trim().length < 8) return "آدرس کامل‌تری بنویس.";
  if (!r.lines.length || r.lines.length > 50) return "سبد خالی است یا بیش از حد بزرگ است.";
  for (const l of r.lines) {
    if (!UUID.test(l.variantId)) return "یکی از کالاها شناسه‌ی معتبر ندارد.";
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > MAX_LINE_QUANTITY) return "تعداد یکی از کالاها معتبر نیست.";
  }
  if (!r.idempotencyKey || r.idempotencyKey.length > 100) return "شناسه‌ی درخواست نامعتبر است.";
  return null;
}

/** Maps Postgres/PostgREST errors raised by public.create_order to user-facing outcomes. */
export function mapOrderError(e: { message: string; code?: string }): PlaceOrderResult {
  const m = e.message ?? "";
  // the same idempotency key was already used for a DIFFERENT request: retrying with the same key can never succeed
  if (e.code === "P0409" || /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/.test(m)) {
    return fail("conflict", "این درخواست با یک سفارش قبلی (با محتوای متفاوت) تداخل دارد؛ سبد و اطلاعات را بررسی کن و دوباره ثبت کن.");
  }
  if (/IDEMPOTENCY_KEY_REQUIRED/.test(m)) return fail("validation", "شناسه‌ی درخواست نامعتبر است؛ دوباره تلاش کن.");
  if (e.code === "P0001" || /insufficient stock/i.test(m)) return fail("stock", "موجودی یکی از کالاها کافی نیست.");
  if (e.code === "P0002" || /unavailable/i.test(m)) return fail("unavailable", "یکی از کالاها دیگر قابل سفارش نیست.");
  if (e.code === "28000" || /not authenticated/i.test(m) || /JWT/i.test(m)) return fail("auth", "برای ثبت سفارش وارد حساب شو.");
  if (e.code === "42501" || /banned/i.test(m)) return fail("auth", "این حساب اجازه‌ی ثبت سفارش ندارد.");
  if (e.code === "22023" || /invalid|address needs|quantity/i.test(m)) return fail("validation", "اطلاعات سفارش معتبر نیست؛ فرم را بررسی کن.");
  if (/fetch|network|timeout|failed to/i.test(m)) return fail("network", "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.", true);
  return fail("unknown", "ثبت سفارش ناموفق بود؛ دوباره تلاش کن.", true);
}

/**
 * Creates the order through public.create_order. Totals come back from the server; the same idempotency key
 * always yields the same order, so retrying after a timeout or a double click can never create a second one.
 */
export async function placeServerOrder(sb: RpcClient, r: OrderRequest): Promise<PlaceOrderResult> {
  const invalid = validateOrderRequest(r);
  if (invalid) return fail("validation", invalid);
  let res;
  try {
    res = await sb.rpc("create_order", {
      p_address: {
        full_name: r.customer.name.trim(),
        phone: normalizeIranMobile(r.customer.phone),
        city: r.customer.city.trim(),
        address_line: r.customer.address.trim(),
      },
      p_items: r.lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity })),
      p_note: r.note?.trim() || null,
      p_idempotency_key: r.idempotencyKey,
    });
  } catch (e) {
    return fail("network", e instanceof Error ? e.message : "ارتباط با سرور برقرار نشد.", true);
  }
  if (res.error) return mapOrderError(res.error);
  const row = (Array.isArray(res.data) ? res.data[0] : res.data) as Record<string, unknown> | undefined;
  const nums = ["subtotal", "shipping_total", "grand_total"].map((k) => Number(row?.[k]));
  if (!row || typeof row.order_id !== "string" || typeof row.order_code !== "string" || !nums.every(Number.isSafeInteger)) {
    return fail("unknown", "پاسخ سرور نامعتبر بود؛ وضعیت سفارش را در حساب خودت بررسی کن.");
  }
  return { ok: true, orderId: row.order_id, code: row.order_code, subtotalIrr: nums[0], shippingIrr: nums[1], totalIrr: nums[2] };
}

export type ServerOrderStatus = { status: string; expiresAt: string | null; totalIrr: number } | null;

/** Reads the real status of an order the caller owns (RLS limits the row to its owner). */
export async function fetchOrderStatus(sb: RpcClient, orderId: string): Promise<ServerOrderStatus> {
  const { data, error } = await sb.from("orders").select("status, expires_at, grand_total").eq("id", orderId).maybeSingle();
  if (error || !data) return null;
  const d = data as { status: string; expires_at: string | null; grand_total: number | string };
  return { status: d.status, expiresAt: d.expires_at, totalIrr: Number(d.grand_total) };
}

const KEY_STORAGE = "setchi_order_attempt_v1";
/**
 * One idempotency key per cart content: a retry of the SAME cart reuses the key (no duplicate order);
 * a changed cart gets a fresh key. `signature` must summarise the lines (variant + quantity) and address.
 */
export function attemptKey(signature: string, store: Pick<Storage, "getItem" | "setItem"> = sessionStorage, make: () => string = () => crypto.randomUUID()): string {
  try {
    const cur = JSON.parse(store.getItem(KEY_STORAGE) ?? "null") as { sig: string; key: string } | null;
    if (cur?.sig === signature && typeof cur.key === "string") return cur.key;
  } catch { /* corrupted: fall through to a new key */ }
  const key = make();
  try { store.setItem(KEY_STORAGE, JSON.stringify({ sig: signature, key })); } catch { /* storage unavailable: key only lives for this call */ }
  return key;
}
export const clearAttemptKey = (store: Pick<Storage, "removeItem"> = sessionStorage) => { try { store.removeItem(KEY_STORAGE); } catch { /* ignore */ } };
