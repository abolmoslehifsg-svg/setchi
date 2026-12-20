"use client";

import { useCallback, useEffect, useState } from "react";
import { useSeller } from "@/components/seller/SellerGate";
import { OrderStatusBadge } from "@/components/seller/StatusBadge";
import { listOrders, setOrderStatus, shipOrder, type OrderPage, type OrderRow } from "@/lib/seller/client";
import { dateFa, irrLabel, num } from "@/lib/seller/format";
import { SELLER_ORDER_STATUS_LABEL } from "@/lib/seller/model";

const PAGE = 20;

function Order({ o, onChanged, onError }: { o: OrderRow; onChanged: () => void; onError: (m: string) => void }) {
  const { client } = useSeller();
  const [busy, setBusy] = useState(false);
  const [ship, setShip] = useState(false);
  const [carrier, setCarrier] = useState("");
  const [code, setCode] = useState("");
  const run = async (fn: () => ReturnType<typeof setOrderStatus>) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) onError(r.message); else { setShip(false); onChanged(); }
  };
  const st = o.order_status;
  return (
    <li className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold" dir="ltr">{o.order_code ?? o.id.slice(0, 8)}</span>
        <span className="text-xs text-[var(--secondary)]">{dateFa(o.created_at)}</span>
        <OrderStatusBadge status={st} />
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {o.items.map((it, i) => (
          <li key={i} className="flex justify-between gap-2"><span>{it.title_fa} · {it.size}/{it.color} × {num(it.quantity)}</span><span>{irrLabel(it.line_total)}</span></li>
        ))}
      </ul>
      <dl className="mt-3 grid gap-2 border-t border-[var(--border)] pt-3 text-xs sm:grid-cols-3">
        <div><dt className="text-[var(--secondary)]">جمع اقلام</dt><dd className="font-semibold">{irrLabel(o.items_subtotal)}</dd></div>
        <div><dt className="text-[var(--secondary)]">کمیسیون ({num(o.commission_pct)}٪)</dt><dd className="font-semibold">{irrLabel(o.commission_amount)}</dd></div>
        <div><dt className="text-[var(--secondary)]">سهم تو</dt><dd className="font-semibold">{irrLabel(o.seller_net)}</dd></div>
      </dl>
      {o.shipment?.tracking_code && <p className="mt-2 text-xs">ارسال با {o.shipment.carrier} · کد رهگیری <span dir="ltr">{o.shipment.tracking_code}</span></p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {st === "pending" && <button type="button" disabled={busy} onClick={() => run(() => setOrderStatus(client, o.id, "accepted"))} className="btn btn-primary min-h-11 px-4 text-xs disabled:opacity-50">تأیید سفارش</button>}
        {st === "accepted" && <button type="button" disabled={busy} onClick={() => run(() => setOrderStatus(client, o.id, "preparing"))} className="btn btn-primary min-h-11 px-4 text-xs disabled:opacity-50">شروع آماده‌سازی</button>}
        {st === "preparing" && !ship && <button type="button" onClick={() => setShip(true)} className="btn btn-cta min-h-11 px-4 text-xs">ثبت ارسال</button>}
      </div>
      {ship && (
        <form className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void run(() => shipOrder(client, o.id, carrier, code)); }}>
          <label className="text-xs">شرکت حمل<input required value={carrier} onChange={(e) => setCarrier(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm" /></label>
          <label className="text-xs">کد رهگیری<input required dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm" /></label>
          <button type="submit" disabled={busy} className="btn btn-cta min-h-11 self-end px-4 text-xs disabled:opacity-50">تأیید ارسال</button>
        </form>
      )}
    </li>
  );
}

export default function SellerOrders() {
  const { client } = useSeller();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<OrderPage | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    const r = await listOrders(client, { status, limit: PAGE, offset: page * PAGE });
    if (r.ok) setData(r.data); else setErr(r.message);
  }, [client, status, page]);
  useEffect(() => { void load(); }, [load]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">سفارش‌ها</h1>
      <p className="mb-4 text-xs text-[var(--secondary)]">فقط سفارش‌های پرداخت‌شده‌ی فروشگاه تو نمایش داده می‌شود. اطلاعات شخصی و نشانی خریدار در این بخش نمایش داده نمی‌شود.</p>
      <label className="mb-4 block max-w-xs text-xs">وضعیت
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className="mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm">
          <option value="">همه</option>
          {Object.entries(SELLER_ORDER_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {err && <p role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
      {!data && !err && <p role="status" className="text-[var(--secondary)]">در حال بارگذاری…</p>}
      {data && data.rows.length === 0 && <p role="status" className="rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">سفارشی پیدا نشد.</p>}
      {data && data.rows.length > 0 && <ul className="space-y-3">{data.rows.map((o) => <Order key={o.id} o={o} onChanged={load} onError={setErr} />)}</ul>}
      {data && data.total > PAGE && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page === 0} onClick={() => setPage((x) => x - 1)} className="btn btn-ghost min-h-11 px-4 disabled:opacity-40">قبلی</button>
          <span>{num(page + 1)} / {num(pages)}</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage((x) => x + 1)} className="btn btn-ghost min-h-11 px-4 disabled:opacity-40">بعدی</button>
        </div>
      )}
    </div>
  );
}
