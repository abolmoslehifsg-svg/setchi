"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatPrice } from "@/data/products";
import { fetchDashboardStats, type DashboardStats, type LiveClient } from "@/lib/admin-live-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { getActiveApprox, getSalesSummary, getVisitCount } from "@/lib/admin-stats";

const toToman = (irr: number | string) => Math.round(Number(irr) / 10);
const ORDER_FA: Record<string, string> = {
  pending_payment: "در انتظار پرداخت", paid: "پرداخت‌شده", processing: "در حال پردازش", partially_shipped: "ارسال جزئی", shipped: "ارسال‌شده",
  delivered: "تحویل‌شده", cancelled: "لغوشده", refunded: "مرجوع‌شده", partially_refunded: "مرجوعی جزئی",
};

export default function AdminDashboard() {
  const live = isSupabaseConfigured();
  const [state, setState] = useState<"loading" | "ready" | "error">(live ? "loading" : "ready");
  const [error, setError] = useState("");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  // local demo mode only (Supabase not configured): browser counters, clearly labelled
  const [local, setLocal] = useState({ visits: 0, active: 0, salesCount: 0, revenue: 0, recent: [] as { nameFa: string; price: number; at: number }[], top: [] as { nameFa: string; count: number; total: number }[] });

  const load = () => {
    setState("loading");
    void fetchDashboardStats(getSupabase() as unknown as LiveClient | null).then((r) => {
      if (r.ok) { setStats(r.data); setState("ready"); setError(""); } else { setState("error"); setError(r.message); }
    });
  };

  useEffect(() => {
    if (live) { load(); return; }
    const s = getSalesSummary();
    setLocal({ visits: getVisitCount(), active: getActiveApprox(), salesCount: s.totalSales, revenue: s.revenue, recent: s.recent, top: s.top.slice(0, 8) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fmtTime = (t: number) =>
    new Date(t).toLocaleString("fa-IR", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl" dir="rtl">
      <div className="mb-8 text-right">
        <h1 className="text-3xl font-bold">خوش آمدی</h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          {live ? "خلاصه وضعیت ستچی از دیتابیس" : "حالت نمایشی: آمار این مرورگر (Supabase پیکربندی نشده)"}
        </p>
      </div>

      {live && state === "loading" && <p role="status" className="mb-6 text-sm text-[var(--secondary)]">در حال دریافت آمار از دیتابیس…</p>}
      {live && state === "error" && (
        <div role="alert" className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm text-right">
          دریافت آمار ناموفق بود: {error}{" "}
          <button type="button" className="underline" onClick={load}>تلاش دوباره</button>
        </div>
      )}

      {live && stats && state === "ready" && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
            <Card title="محصولات" value={String(stats.products.total)} sub={`${stats.products.active} فعال`} />
            <Card title="فروشندگان فعال" value={String(stats.sellers.approved)} sub={`${stats.sellers.pending} در انتظار تأیید`} />
            <Card title="سفارش پرداخت‌شده" value={String(stats.orders.paid_count)} sub={`${stats.orders.pending_payment} در انتظار پرداخت · ${stats.orders.total} کل`} />
            <Card title="درآمد (سفارش‌های پرداخت‌شده)" value={formatPrice(toToman(stats.orders.revenue_irr))} sub="بدون کسر مرجوعی" />
            <Card title="موجودی انبار" value={String(Number(stats.inventory_units))} sub="واحد قابل فروش (محصولات فعال)" />
            <Card title="بازدیدکنندهٔ امروز" value={String(stats.visits.today)} sub="بازدیدکنندهٔ یکتا" />
            <Card title="۲۴ ساعت اخیر" value={String(stats.visits.last24h)} sub="بازدیدکنندهٔ یکتا" />
            <Card title="۷ / ۳۰ روز" value={`${stats.visits.last7d} / ${stats.visits.last30d}`} sub="بازدیدکنندهٔ یکتا" />
          </div>

          <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
            <h2 className="font-bold mb-4">آخرین سفارش‌ها</h2>
            {stats.recent_orders.length === 0 ? (
              <p className="text-sm text-[var(--secondary)]">هنوز سفارشی ثبت نشده.</p>
            ) : (
              <ul className="space-y-2">
                {stats.recent_orders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 text-sm border-b border-[var(--border)] pb-2 last:border-0">
                    <span className="font-medium">{o.order_code ?? o.id.slice(0, 8)} · {ORDER_FA[o.status] ?? o.status}</span>
                    <span className="text-[var(--secondary)] shrink-0">{formatPrice(toToman(o.grand_total))} · {fmtTime(Date.parse(o.created_at))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
            <h2 className="font-bold mb-4">پرفروش‌ها</h2>
            {stats.top_products.length === 0 ? (
              <p className="text-sm text-[var(--secondary)]">هنوز فروشی ثبت نشده.</p>
            ) : (
              <ul className="space-y-2">
                {stats.top_products.map((t) => (
                  <li key={t.title} className="flex items-center justify-between gap-3 text-sm border-b border-[var(--border)] pb-2 last:border-0">
                    <span className="font-medium">{t.title}</span>
                    <span className="text-[var(--secondary)] shrink-0">{t.qty} عدد · {formatPrice(toToman(t.total))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {!live && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
            <Card title="بازدید" value={String(local.visits)} sub="ثبت‌شده محلی" />
            <Card title="فعال تقریبی" value={String(local.active)} sub="۲۴ ساعت اخیر" />
            <Card title="فروش" value={String(local.salesCount)} sub="نمایشی" />
            <Card title="درآمد" value={formatPrice(local.revenue)} sub="نمایشی" />
          </div>
          <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
            <h2 className="font-bold mb-4">آخرین فروش‌ها (نمایشی)</h2>
            {local.recent.length === 0 ? <p className="text-sm text-[var(--secondary)]">هنوز فروشی ثبت نشده.</p> : (
              <ul className="space-y-2">{local.recent.map((x, i) => (
                <li key={`${x.at}-${i}`} className="flex items-center justify-between gap-3 text-sm border-b border-[var(--border)] pb-2 last:border-0">
                  <span className="font-medium">{x.nameFa}</span><span className="text-[var(--secondary)] shrink-0">{formatPrice(x.price)} · {fmtTime(x.at)}</span>
                </li>))}</ul>)}
          </section>
        </>
      )}

      <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-right">
        <h2 className="font-bold mb-3">دسترسی سریع</h2>
        <div className="flex flex-wrap gap-2">
          {[
            ["/admin/products/", "محصولات"],
            ["/admin/orders/", "سفارش‌ها"],
            ["/admin/sellers/", "فروشندگان"],
            ["/admin/outfits/", "استایل‌ها"],
            ["/admin/content/", "صفحهٔ خانه"],
            ["/wardrobe/", "کمد (سایت)"],
            ["/style-assistant/", "دستیار (سایت)"],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--muted)]"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>

      <p className="mt-6 text-[11px] text-[var(--secondary)] leading-relaxed text-right">
        {live
          ? "این اعداد مستقیم از دیتابیس خوانده می‌شوند. درآمد فقط سفارش‌های پرداخت‌شده را می‌شمارد و مرجوعی جزئی را کسر نمی‌کند. بازدید = بازدیدکنندهٔ ناشناس یکتا در روز (بدون اطلاعات شخصی)."
          : "حالت نمایشی: آمار روی همین مرورگر (localStorage) است و واقعی نیست."}
      </p>
    </div>
  );
}

function Card({
  title,
  value,
  sub,
}: {
  title: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-right">
      <p className="text-xs text-[var(--secondary)]">{title}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] text-[var(--secondary)]">{sub}</p>
    </div>
  );
}
