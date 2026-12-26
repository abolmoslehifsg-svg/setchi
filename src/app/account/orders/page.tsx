"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCustomerSession } from "@/lib/customer-auth";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { fetchMyOrders, type MyOrder } from "@/lib/marketplace/my-orders";
import { formatPrice } from "@/data/products";
import { loadMyRefunds, loadOrderTracking, requestRefund, type MyRefund, type TrackingRow } from "@/lib/account-data";

const REFUND_FA: Record<string, string> = { requested: "در انتظار بررسی", approved: "تأییدشده (پرداخت وجه هنوز انجام نشده)", rejected: "ردشده", refunded: "وجه بازگردانده شد" };
const REFUNDABLE = new Set(["paid", "processing", "partially_shipped", "shipped", "delivered", "partially_refunded"]);

const STATUS_FA: Record<string, string> = {
  pending_payment: "در انتظار پرداخت", paid: "پرداخت‌شده", processing: "در حال پردازش", partially_shipped: "ارسال جزئی", shipped: "ارسال‌شده",
  delivered: "تحویل‌شده", cancelled: "لغو‌شده", refunded: "بازپرداخت‌شده", partially_refunded: "بازپرداخت جزئی",
};

export default function MyOrdersPage() {
  const { user, ready } = useCustomerSession();
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [error, setError] = useState("");
  const [refunds, setRefunds] = useState<MyRefund[]>([]);
  const [track, setTrack] = useState<Record<string, TrackingRow[] | "loading" | "error">>({});
  const [form, setForm] = useState<{ id: string; amount: string; reason: string } | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const uid = user?.source === "supabase" ? user.id ?? null : null;

  const load = async (id: string) => {
    setState("loading");
    const r = await fetchMyOrders(id);
    if (r.ok) { setOrders(r.orders); setState("ready"); setError(""); } else { setError(r.error); setState("error"); }
    const rf = await loadMyRefunds();
    if (rf.ok) setRefunds(rf.value);
  };
  const showTracking = async (id: string) => {
    setTrack((t) => ({ ...t, [id]: "loading" }));
    const r = await loadOrderTracking(id);
    setTrack((t) => ({ ...t, [id]: r.ok ? r.value : "error" }));
  };
  const submitRefund = async () => {
    if (!form) return;
    const toman = Number(form.amount.replace(/[^0-9]/g, ""));
    const r = await requestRefund(form.id, toman * 10, form.reason);
    if (!r.ok) return setNote({ ok: false, text: `ثبت نشد: ${r.error}` });
    setNote({ ok: true, text: "درخواست بازپرداخت ثبت شد و منتظر بررسی مدیر است. این به معنای پرداخت وجه نیست." });
    setForm(null);
    if (uid) await load(uid);
  };
  useEffect(() => { if (uid) void load(uid); else { setOrders([]); setState("idle"); } }, [uid]);

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10" dir="rtl">
      <h1 className="text-2xl font-bold">سفارش‌های من</h1>
      <p className="mt-1 text-xs"><Link href="/account/addresses/" className="underline">آدرس‌های من</Link> · <Link href="/account/settings/" className="underline">تنظیمات حساب</Link></p>
      {!isSupabaseConfigured() && <p role="status" className="mt-4 text-sm text-[var(--secondary)]">تاریخچهٔ سفارش فقط با حساب کاربری واقعی در دسترس است.</p>}
      {isSupabaseConfigured() && ready && !uid && (
        <p role="status" className="mt-4 text-sm">برای دیدن سفارش‌ها <Link href="/auth/login/" className="underline">وارد شو</Link>.</p>
      )}
      {state === "loading" && <p role="status" className="mt-4 text-sm text-[var(--secondary)]">در حال بارگذاری…</p>}
      {state === "error" && <p role="alert" className="mt-4 text-sm text-red-600">{error} <button type="button" className="underline" onClick={() => uid && void load(uid)}>تلاش دوباره</button></p>}
      {note && <p role={note.ok ? "status" : "alert"} className="mt-4 text-sm">{note.text}</p>}
      {state === "ready" && orders.length === 0 && <p className="mt-4 text-sm text-[var(--secondary)]">هنوز سفارشی ثبت نکرده‌ای.</p>}
      {state === "ready" && orders.length > 0 && (
        <ul className="mt-6 space-y-3">
          {orders.map((o) => (
            <li key={o.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold" dir="ltr">{o.code ?? o.id.slice(0, 8)}</span>
                <span>{STATUS_FA[o.status] ?? o.status}</span>
                <span>{formatPrice(Math.round(o.totalIrr / 10))}</span>
                <span className="text-xs text-[var(--secondary)]">{new Date(o.createdAt).toLocaleDateString("fa-IR")}</span>
              </div>
              {o.items.length > 0 && <p className="mt-2 text-xs text-[var(--secondary)]">{o.items.map((i) => `${i.title} × ${i.quantity}`).join("، ")}</p>}
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <button type="button" className="underline" onClick={() => void showTracking(o.id)}>پیگیری مرسوله</button>
                {REFUNDABLE.has(o.status) && <button type="button" className="underline" onClick={() => setForm({ id: o.id, amount: String(Math.round(o.totalIrr / 10)), reason: "" })}>درخواست بازپرداخت</button>}
              </div>
              {track[o.id] === "loading" && <p role="status" className="mt-2 text-xs">در حال دریافت…</p>}
              {track[o.id] === "error" && <p role="alert" className="mt-2 text-xs text-red-600">دریافت وضعیت مرسوله ناموفق بود.</p>}
              {Array.isArray(track[o.id]) && ((track[o.id] as TrackingRow[]).length === 0
                ? <p className="mt-2 text-xs text-[var(--secondary)]">هنوز مرسوله‌ای ثبت نشده است.</p>
                : <ul className="mt-2 text-xs">{(track[o.id] as TrackingRow[]).map((t, k) => <li key={k}>{t.seller ?? "فروشنده"}: {t.status}{t.tracking_code ? ` · ${t.carrier ?? ""} ${t.tracking_code}` : " · کد رهگیری هنوز ثبت نشده"}</li>)}</ul>)}
              {form?.id === o.id && (
                <div className="mt-3 space-y-2 text-xs">
                  <label className="block">مبلغ (تومان)<input inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-transparent p-2" /></label>
                  <label className="block">دلیل<textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="mt-1 w-full rounded-xl border border-[var(--border)] bg-transparent p-2" /></label>
                  <button type="button" onClick={() => void submitRefund()} className="rounded-full border border-[var(--border)] px-3 py-1">ثبت درخواست</button>
                  <button type="button" onClick={() => setForm(null)} className="mr-2 underline">انصراف</button>
                </div>
              )}
              {refunds.filter((r) => r.order_id === o.id).map((r) => <p key={r.id} className="mt-2 text-xs">بازپرداخت {formatPrice(Math.round(Number(r.amount) / 10))}: {REFUND_FA[r.status] ?? r.status}</p>)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
