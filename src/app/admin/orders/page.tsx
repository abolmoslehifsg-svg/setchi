"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPrice } from "@/data/products";
import { listOrders, type LiveClient, type OrderRow } from "@/lib/admin-live-client";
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

  if (!configured) {
    return <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl"><h1 className="text-2xl font-bold">سفارش‌ها</h1>
      <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">لیست سفارش‌ها فقط با دیتابیس Supabase کار می‌کند (پیکربندی نشده).</p></div>;
  }
  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">سفارش‌ها</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">نمای فقط‌خواندنی. تغییر وضعیت سفارش و پرداخت فقط از مسیرهای امن سمت دیتابیس انجام می‌شود (درگاه پرداخت هنوز متصل نیست).</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {["", ...Object.keys(STATUS_FA)].map((f) => (
          <button key={f} type="button" onClick={() => { setOffset(0); setStatus(f); }}
            className={`rounded-full border px-3 py-1.5 text-xs ${status === f ? "bg-[var(--foreground)] text-[var(--background)]" : "border-[var(--border)]"}`}>
            {f ? STATUS_FA[f] : "همه"}
          </button>
        ))}
      </div>
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت سفارش‌ها ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && data && data.orders.length === 0 && <p className="mt-6 text-sm text-[var(--secondary)]">سفارشی وجود ندارد.</p>}
      {state === "ready" && data && data.orders.length > 0 && (
        <>
          <ul className="mt-6 space-y-2">
            {data.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
                <span className="font-medium">{o.order_code ?? o.id.slice(0, 8)} · {o.customer ?? "—"}</span>
                <span className="text-xs text-[var(--secondary)]">{STATUS_FA[o.status] ?? o.status} · {o.item_count} قلم · {o.seller_count} فروشنده · {formatPrice(Math.round(Number(o.grand_total) / 10))} · {new Date(o.created_at).toLocaleDateString("fa-IR")}</span>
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
