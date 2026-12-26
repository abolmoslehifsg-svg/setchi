"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPrice } from "@/data/products";
import { decideRefund, fetchFinanceSummary, listPaymentAttempts, listRefunds, listSettlements, reconcile, type AttemptRow, type FinanceSummary, type RefundRow, type SettlementRow } from "@/lib/admin-commerce-client";
import type { LiveClient } from "@/lib/admin-live-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const toman = (irr: number | string) => formatPrice(Math.round(Number(irr) / 10));
const ATT_FA: Record<string, string> = { initiated: "آغازشده", verified: "تأییدشده", failed: "ناموفق", cancelled: "لغوشده", review: "نیازمند بررسی" };
const REF_FA: Record<string, string> = { requested: "درخواست‌شده", approved: "تأییدشده (پرداخت نشده)", rejected: "ردشده", refunded: "بازپرداخت‌شده" };
const client = () => getSupabase() as unknown as LiveClient | null;

export default function AdminFinancePage() {
  const configured = isSupabaseConfigured();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [sum, setSum] = useState<FinanceSummary | null>(null);
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [issues, setIssues] = useState<{ kind: string; order_id: string | null; detail: string }[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState("loading");
    const c = client();
    const [s, a, r, st] = await Promise.all([fetchFinanceSummary(c), listPaymentAttempts(c), listRefunds(c), listSettlements(c)]);
    const bad = [s, a, r, st].find((x) => !x.ok);
    if (bad && !bad.ok) { setError(bad.message); setState("error"); return; }
    if (s.ok && a.ok && r.ok && st.ok) { setSum(s.data); setAttempts(a.data); setRefunds(r.data); setSettlements(st.data); setState("ready"); setError(""); }
  }, []);
  useEffect(() => { if (configured) void load(); }, [configured, load]);

  const decide = async (id: string, d: "approved" | "rejected") => {
    setBusy(true);
    const r = await decideRefund(client(), id, d);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: `انجام نشد: ${r.message}` });
    setMsg({ ok: true, text: d === "approved" ? "درخواست تأیید شد؛ پرداخت وجه هنوز باید از طریق درگاه انجام شود." : "درخواست رد شد." });
    await load();
  };
  const runReconcile = async () => {
    setBusy(true);
    const r = await reconcile(client());
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: `انجام نشد: ${r.message}` });
    setIssues(r.data);
  };

  if (!configured) return <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl"><h1 className="text-2xl font-bold">مالی و تسویه</h1>
    <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">این بخش فقط با دیتابیس Supabase کار می‌کند (پیکربندی نشده) و عددی از خودش نمی‌سازد.</p></div>;

  const card = "rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4";
  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">مالی و تسویه</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">همهٔ اعداد از جدول‌های پرداخت، سفارش، بازپرداخت و دفتر کل می‌آیند. درگاه پرداخت هنوز ثبت نشده است؛ تا آن زمان پرداخت تأییدشده‌ای وجود ندارد و هیچ مبلغی «پرداخت‌شده» نمایش داده نمی‌شود مگر در دیتابیس باشد.</p>
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-3 text-sm">{msg.text}</p>}
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت اطلاعات مالی ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && sum && (
        <>
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={card}><div className="text-xs text-[var(--secondary)]">درآمد سفارش‌های پرداخت‌شده</div><div className="mt-1 text-lg font-bold">{toman(sum.revenue_irr)}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">کمیسیون پلتفرم</div><div className="mt-1 text-lg font-bold">{toman(sum.commission_irr)}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">سهم فروشندگان</div><div className="mt-1 text-lg font-bold">{toman(sum.seller_payable_irr)}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">پرداخت‌های تأییدشده</div><div className="mt-1 text-lg font-bold">{sum.payments.verified_count} · {toman(sum.payments.verified_irr)}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">در انتظار / ناموفق</div><div className="mt-1 text-lg font-bold">{sum.payments.pending_count} / {sum.payments.failed_count}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">نیازمند بررسی دستی</div><div className="mt-1 text-lg font-bold">{sum.payments.review_count}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">بازپرداخت درخواستی</div><div className="mt-1 text-lg font-bold">{sum.refunds.requested_count} · {toman(sum.refunds.requested_irr)}</div></div>
            <div className={card}><div className="text-xs text-[var(--secondary)]">تسویه: درخواست / پرداخت‌شده</div><div className="mt-1 text-sm font-bold">{toman(sum.settlements.requested_irr)} / {toman(sum.settlements.paid_irr)}</div></div>
          </div>

          <section className="mt-8"><h2 className="font-semibold">درخواست‌های بازپرداخت</h2>
            {refunds.length === 0 ? <p className="mt-2 text-sm text-[var(--secondary)]">درخواستی وجود ندارد.</p> : (
              <ul className="mt-2 space-y-2">{refunds.map((r) => (
                <li key={r.id} className={`${card} text-sm`}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{r.order_code ?? r.order_id.slice(0, 8)} · {toman(r.amount)}</span><span className="text-xs">{REF_FA[r.status] ?? r.status}</span></div>
                  {r.reason && <p className="mt-1 text-xs text-[var(--secondary)]">{r.reason}</p>}
                  {r.status === "requested" && <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy} onClick={() => void decide(r.id, "approved")} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">تأیید</button>
                    <button type="button" disabled={busy} onClick={() => void decide(r.id, "rejected")} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">رد</button></div>}
                </li>))}</ul>)}
          </section>

          <section className="mt-8"><h2 className="font-semibold">تراکنش‌های پرداخت</h2>
            {attempts.length === 0 ? <p className="mt-2 text-sm text-[var(--secondary)]">تراکنشی ثبت نشده است.</p> : (
              <ul className="mt-2 space-y-2">{attempts.map((a) => (
                <li key={a.id} className={`${card} flex flex-wrap items-center justify-between gap-2 text-sm`}>
                  <span className="font-medium">{a.order_code ?? a.order_id.slice(0, 8)} · {a.gateway}</span>
                  <span className="text-xs text-[var(--secondary)]">{ATT_FA[a.status] ?? a.status} · {toman(a.amount)} · {new Date(a.created_at).toLocaleDateString("fa-IR")}</span>
                </li>))}</ul>)}
          </section>

          <section className="mt-8"><h2 className="font-semibold">تسویه با فروشندگان</h2>
            {settlements.length === 0 ? <p className="mt-2 text-sm text-[var(--secondary)]">تسویه‌ای ثبت نشده است. (ثبت و پرداخت تسویه هنوز از این پنل انجام نمی‌شود.)</p> : (
              <ul className="mt-2 space-y-2">{settlements.map((s) => (
                <li key={s.id} className={`${card} flex flex-wrap items-center justify-between gap-2 text-sm`}><span className="font-medium">{s.shop_name}</span><span className="text-xs text-[var(--secondary)]">{s.status} · {toman(s.amount)}</span></li>))}</ul>)}
          </section>

          <section className="mt-8"><h2 className="font-semibold">تطبیق دفتر کل</h2>
            <p className="mt-1 text-xs text-[var(--secondary)]">ناسازگاری‌های شناخته‌شده‌ی دفتر کل: {sum.ledger_issues}</p>
            <button type="button" disabled={busy} onClick={() => void runReconcile()} className="mt-2 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs">اجرای تطبیق</button>
            {issues && (issues.length === 0 ? <p role="status" className="mt-2 text-sm">ناسازگاری‌ای پیدا نشد.</p> : <ul className="mt-2 space-y-1 text-xs">{issues.map((i, k) => <li key={k}>{i.kind}: {i.detail}</li>)}</ul>)}
          </section>
        </>
      )}
    </div>
  );
}
