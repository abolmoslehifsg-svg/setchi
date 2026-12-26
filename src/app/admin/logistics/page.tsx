"use client";

import { useCallback, useEffect, useState } from "react";
import { confirmDelivery, listShipments, updateTracking, type ShipmentRow } from "@/lib/admin-commerce-client";
import type { LiveClient } from "@/lib/admin-live-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const FA: Record<string, string> = { accepted: "پذیرفته‌شده", preparing: "در حال آماده‌سازی", shipped: "ارسال‌شده", delivered: "تحویل‌شده" };
const PAGE = 50;
const client = () => getSupabase() as unknown as LiveClient | null;

export default function AdminLogisticsPage() {
  const configured = isSupabaseConfigured();
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: ShipmentRow[] } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ id: string; carrier: string; code: string } | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    const r = await listShipments(client(), status || null, PAGE, offset);
    if (r.ok) { setData(r.data); setState("ready"); setError(""); } else { setState("error"); setError(r.message); }
  }, [status, offset]);
  useEffect(() => { if (configured) void load(); }, [configured, load]);

  const deliver = async (id: string) => {
    if (!confirm("تحویل این مرسوله به مشتری تأیید شود؟")) return;
    setBusy(true);
    const r = await confirmDelivery(client(), id);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: `انجام نشد: ${r.message}` });
    setMsg({ ok: true, text: "تحویل در دیتابیس ثبت شد." });
    await load();
  };
  const saveTracking = async () => {
    if (!edit) return;
    setBusy(true);
    const r = await updateTracking(client(), edit.id, edit.carrier, edit.code);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: `انجام نشد: ${r.message}` });
    setEdit(null); setMsg({ ok: true, text: "اطلاعات رهگیری در دیتابیس ذخیره شد." });
    await load();
  };

  if (!configured) return <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl"><h1 className="text-2xl font-bold">لجستیک SETCHI</h1>
    <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">این بخش فقط با دیتابیس Supabase کار می‌کند (پیکربندی نشده).</p></div>;
  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">لجستیک SETCHI</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">مرسوله‌های واقعی فروشندگان. ارسال را فروشنده با کد رهگیری ثبت می‌کند؛ تأیید تحویل از اینجا انجام می‌شود. اتصال خودکار به شرکت حمل‌ونقل برقرار نیست و هیچ مرسوله‌ای از اینجا «ارسال» نمی‌شود.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {["", ...Object.keys(FA)].map((f) => (
          <button key={f} type="button" onClick={() => { setOffset(0); setStatus(f); }} className={`rounded-full border px-3 py-1.5 text-xs ${status === f ? "bg-[var(--foreground)] text-[var(--background)]" : "border-[var(--border)]"}`}>{f ? FA[f] : "همه"}</button>
        ))}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-3 text-sm">{msg.text}</p>}
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && data && data.rows.length === 0 && <p className="mt-6 text-sm text-[var(--secondary)]">مرسوله‌ای وجود ندارد.</p>}
      {state === "ready" && data && data.rows.length > 0 && (
        <>
          <ul className="mt-6 space-y-2">
            {data.rows.map((s) => (
              <li key={s.seller_order_id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{s.order_code ?? s.order_id.slice(0, 8)} · {s.shop_name}</span>
                  <span className="text-xs text-[var(--secondary)]">{FA[s.status] ?? s.status}{s.tracking_code ? ` · ${s.carrier ?? ""} ${s.tracking_code}` : ""}</span>
                </div>
                {s.status === "shipped" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => void deliver(s.seller_order_id)} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">تأیید تحویل</button>
                    <button type="button" disabled={busy} onClick={() => setEdit({ id: s.seller_order_id, carrier: s.carrier ?? "", code: s.tracking_code ?? "" })} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs">ویرایش رهگیری</button>
                  </div>
                )}
                {edit?.id === s.seller_order_id && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input aria-label="شرکت حمل" className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs" value={edit.carrier} onChange={(e) => setEdit({ ...edit, carrier: e.target.value })} placeholder="شرکت حمل" />
                    <input aria-label="کد رهگیری" dir="ltr" className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} placeholder="کد رهگیری" />
                    <button type="button" disabled={busy} onClick={() => void saveTracking()} className="rounded-full bg-[var(--foreground)] px-3 py-1 text-xs text-[var(--background)]">ذخیره</button>
                    <button type="button" onClick={() => setEdit(null)} className="text-xs underline">انصراف</button>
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
