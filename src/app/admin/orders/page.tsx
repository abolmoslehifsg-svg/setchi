"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPrice } from "@/data/products";
import { listOrders, type LiveClient, type OrderRow } from "@/lib/admin-live-client";
import { cancelOrder, fetchOrderDetail, type OrderDetail } from "@/lib/admin-commerce-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const STATUS_FA: Record<string, string> = {
  pending_payment: "در انتظار پرداخت", paid: "پرداخت‌شده", processing: "در حال پردازش", partially_shipped: "ارسال جزئی", shipped: "ارسال‌شده",
  delivered: "تحویل‌شده", cancelled: "لغوشده", refunded: "مرجوع‌شده", partially_refunded: "مرجوعی جزئی",
};
const PAGE = 30;

export default function AdminOrdersPage() {
  const configured = isSupabaseConfigured();
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; orders: OrderRow[] } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    const r = await listOrders(getSupabase() as unknown as LiveClient | null, status || null, PAGE, offset);
    if (r.ok) { setData(r.data); setState("ready"); setError(""); } else { setState("error"); setError(r.message); }
  }, [status, offset]);
  useEffect(() => { if (configured) void load(); }, [configured, load]);

  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [dState, setDState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [dError, setDError] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = async (id: string) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setDetail(null); setDState("loading");
    const r = await fetchOrderDetail(getSupabase() as unknown as LiveClient | null, id);
    if (r.ok) { setDetail(r.data); setDState("ready"); } else { setDError(r.message); setDState("error"); }
  };
  const cancel = async (id: string) => {
    if (!confirm("این سفارش پرداخت‌نشده لغو و موجودی رزروشده آزاد شود؟")) return;
    setBusy(true);
    const r = await cancelOrder(getSupabase() as unknown as LiveClient | null, id);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: `انجام نشد: ${r.message}` });
    setMsg({ ok: true, text: "سفارش در دیتابیس لغو شد." });
    setOpen(null);
    await load();
  };

  if (!configured) {
    return <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl"><h1 className="text-2xl font-bold">سفارش‌ها</h1>
      <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">لیست سفارش‌ها فقط با دیتابیس Supabase کار می‌کند (پیکربندی نشده).</p></div>;
  }
  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">سفارش‌ها</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">جزئیات هر سفارش را ببینید و سفارش‌های پرداخت‌نشده را لغو کنید. وضعیت «پرداخت‌شده» فقط از مسیر امن تأیید پرداخت (سمت سرور) ثبت می‌شود و از این پنل قابل تغییر نیست؛ درگاه پرداخت هنوز متصل نیست.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {["", ...Object.keys(STATUS_FA)].map((f) => (
          <button key={f} type="button" onClick={() => { setOffset(0); setStatus(f); }}
            className={`rounded-full border px-3 py-1.5 text-xs ${status === f ? "bg-[var(--foreground)] text-[var(--background)]" : "border-[var(--border)]"}`}>
            {f ? STATUS_FA[f] : "همه"}
          </button>
        ))}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-3 text-sm">{msg.text}</p>}
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت سفارش‌ها ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && data && data.orders.length === 0 && <p className="mt-6 text-sm text-[var(--secondary)]">سفارشی وجود ندارد.</p>}
      {state === "ready" && data && data.orders.length > 0 && (
        <>
          <ul className="mt-6 space-y-2">
            {data.orders.map((o) => (
              <li key={o.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => void toggle(o.id)} aria-expanded={open === o.id} className="font-medium text-right">{o.order_code ?? o.id.slice(0, 8)} · {o.customer ?? "—"}</button>
                  <span className="text-xs text-[var(--secondary)]">{STATUS_FA[o.status] ?? o.status} · {o.item_count} قلم · {o.seller_count} فروشنده · {formatPrice(Math.round(Number(o.grand_total) / 10))} · {new Date(o.created_at).toLocaleDateString("fa-IR")}</span>
                </div>
                {open === o.id && (
                  <div className="mt-3 border-t border-[var(--border)] pt-3 text-xs">
                    {dState === "loading" && <p role="status">در حال دریافت جزئیات…</p>}
                    {dState === "error" && <p role="alert">دریافت جزئیات ناموفق بود: {dError}</p>}
                    {dState === "ready" && detail && (
                      <div className="space-y-2">
                        <p>موجودی: {detail.order.stock_state} · ارسال: {formatPrice(Math.round(Number(detail.order.shipping_total) / 10))}{detail.order.address?.city ? ` · شهر: ${String(detail.order.address.city)}` : ""}</p>
                        <ul>{detail.items.map((i, k) => <li key={k}>{i.title} ({i.size}/{i.color}) × {i.quantity}</li>)}</ul>
                        {detail.seller_orders.map((so) => <p key={so.id}>{so.seller}: {so.status}{so.shipment?.tracking_code ? ` · ${so.shipment.carrier ?? ""} ${so.shipment.tracking_code}` : ""} · کمیسیون {formatPrice(Math.round(Number(so.commission_amount) / 10))}</p>)}
                        {detail.payment_attempts.length > 0 && <p>پرداخت‌ها: {detail.payment_attempts.map((a) => `${a.gateway}:${a.status}`).join("، ")}</p>}
                        {detail.refunds.length > 0 && <p>بازپرداخت‌ها: {detail.refunds.map((r) => r.status).join("، ")}</p>}
                        {o.status === "pending_payment" && <button type="button" disabled={busy} onClick={() => void cancel(o.id)} className="rounded-full border border-[var(--border)] px-3 py-1">لغو سفارش</button>}
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center gap-3 text-xs">
            <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} className="rounded-full border border-[var(--border)] px-3 py-1.5 disabled:opacity-40">قبلی</button>
            <span>{offset + 1}–{Math.min(offset + PAGE, data.total)} از {data.total}</span>
            <button type="button" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)} className="rounded-full border border-[var(--border)] px-3 py-1.5 disabled:opacity-40">بعدی</button>
          </div>
        </>
      )}
    </div>
  );
}
