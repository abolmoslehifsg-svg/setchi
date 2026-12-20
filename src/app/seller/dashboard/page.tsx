"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSeller } from "@/components/seller/SellerGate";
import { OrderStatusBadge } from "@/components/seller/StatusBadge";
import { getStats, type Stats } from "@/lib/seller/client";
import { dateFa, irrLabel, num } from "@/lib/seller/format";

function Card({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const body = (
    <div className="h-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <p className="text-xs text-[var(--secondary)]">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--secondary)]">{hint}</p>}
    </div>
  );
  return href ? <Link href={href} className="block hover:opacity-90">{body}</Link> : body;
}

export default function SellerDashboard() {
  const { seller, client } = useSeller();
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    const r = await getStats(client);
    if (r.ok) setStats(r.data); else setErr(r.message);
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      <h1 className="text-2xl font-bold">{seller.shop_name}</h1>
      <p className="mb-6 mt-1 text-sm text-[var(--secondary)]">کمیسیون پلتفرم برای فروشگاه تو: {num(seller.commission_pct)}٪ (فقط توسط مدیر تغییر می‌کند)</p>
      {err && (
        <p role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {err} <button type="button" onClick={load} className="underline">تلاش دوباره</button>
        </p>
      )}
      {!stats && !err && <p role="status" className="text-[var(--secondary)]">در حال بارگذاری آمار…</p>}
      {stats && (
        <>
          <section aria-labelledby="s-products" className="mb-8">
            <h2 id="s-products" className="mb-3 font-semibold">محصولات</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card label="کل محصولات" value={num(stats.products.total)} href="/seller/products/" />
              <Card label="منتشرشده" value={num(stats.products.active)} href="/seller/products/?status=active" />
              <Card label="در انتظار تأیید" value={num(stats.products.pending_review)} href="/seller/products/?status=pending_review" />
              <Card label="ردشده" value={num(stats.products.rejected)} href="/seller/products/?status=rejected" />
            </div>
          </section>
          <section aria-labelledby="s-orders" className="mb-8">
            <h2 id="s-orders" className="mb-3 font-semibold">سفارش‌ها و فروش</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card label="کل سفارش‌های پرداخت‌شده" value={num(stats.orders.total)} href="/seller/orders/" />
              <Card label="نیازمند اقدام" value={num(stats.orders.action_required)} href="/seller/orders/" />
              <Card label="فروش ناخالص" value={irrLabel(stats.sales.gross_irr)} hint={`${num(stats.sales.orders_counted)} سفارش`} />
              <Card label="موجودی قابل‌فروش" value={num(stats.inventory.available_sellable)} hint={`کل موجودی (همه‌ی وضعیت‌ها): ${num(stats.inventory.available_all)} · رزرو: ${num(stats.inventory.reserved)}`} />
            </div>
            <dl className="mt-3 grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-[var(--secondary)]">فروش ناخالص</dt><dd className="font-semibold">{irrLabel(stats.sales.gross_irr)}</dd></div>
              <div><dt className="text-xs text-[var(--secondary)]">کمیسیون پلتفرم (ثبت‌شده روی هر سفارش)</dt><dd className="font-semibold">{irrLabel(stats.sales.commission_irr)}</dd></div>
              <div><dt className="text-xs text-[var(--secondary)]">سهم فروشنده</dt><dd className="font-semibold">{irrLabel(stats.sales.net_irr)}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-[var(--secondary)]">
              مبالغ همان اعدادی است که هنگام ثبت هر سفارش ذخیره شده؛ سفارش‌های لغو/مرجوع‌شده حساب نمی‌شوند.
              {stats.orders.partially_refunded > 0 && ` ${num(stats.orders.partially_refunded)} سفارش مرجوعی جزئی دارد و مبلغ مرجوعی از این اعداد کم نشده است.`} تسویه‌حساب (پرداخت به فروشنده) در این بخش نمایش داده نمی‌شود.
            </p>
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="s-best">
              <h2 id="s-best" className="mb-2 font-semibold">پرفروش‌ترین‌ها</h2>
              {stats.best_sellers.length === 0 ? <p className="text-sm text-[var(--secondary)]">هنوز فروشی ثبت نشده است.</p> : (
                <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)]">
                  {stats.best_sellers.map((b) => (
                    <li key={b.product_id} className="flex justify-between gap-3 p-3 text-sm"><span>{b.title_fa}</span><span className="shrink-0 text-[var(--secondary)]">{num(b.quantity)} عدد · {irrLabel(b.revenue_irr)}</span></li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="s-low">
              <h2 id="s-low" className="mb-2 font-semibold">موجودی کم</h2>
              {stats.low_stock.length === 0 ? <p className="text-sm text-[var(--secondary)]">موجودی هیچ واریانتی کم نیست.</p> : (
                <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)]">
                  {stats.low_stock.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3 p-3 text-sm">
                      <Link href={`/seller/products/edit/?id=${l.product_id}`} className="text-link">{l.title_fa} · {l.size} / {l.color}</Link>
                      <span className="shrink-0 font-medium">{num(l.available)} عدد</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="s-recent" className="lg:col-span-2">
              <h2 id="s-recent" className="mb-2 font-semibold">آخرین سفارش‌ها</h2>
              {stats.recent_orders.length === 0 ? <p className="text-sm text-[var(--secondary)]">هنوز سفارشی ندارید.</p> : (
                <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)]">
                  {stats.recent_orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                      <span className="font-medium" dir="ltr">{o.order_code ?? o.id.slice(0, 8)}</span>
                      <span className="text-[var(--secondary)]">{dateFa(o.created_at)}</span>
                      <OrderStatusBadge status={o.status} />
                      <span>{irrLabel(o.items_subtotal)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
