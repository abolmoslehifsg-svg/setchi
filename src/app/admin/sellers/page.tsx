"use client";

import { useCallback, useEffect, useState } from "react";
import { listSellers, setSellerStatus, type LiveClient, type SellerRow } from "@/lib/admin-live-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

const STATUS_FA: Record<string, string> = { pending: "در انتظار تأیید", approved: "تأییدشده", rejected: "ردشده", suspended: "تعلیق" };
const client = () => getSupabase() as unknown as LiveClient | null;

export default function AdminSellersPage() {
  const configured = isSupabaseConfigured();
  const [filter, setFilter] = useState<string>("");
  const [rows, setRows] = useState<SellerRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [commission, setCommission] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setState("loading");
    const r = await listSellers(client(), filter || null);
    if (r.ok) { setRows(r.data); setState("ready"); setError(""); } else { setState("error"); setError(r.message); }
  }, [filter]);

  useEffect(() => { if (configured) void load(); }, [configured, load]);

  if (!configured) {
    return <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl"><h1 className="text-2xl font-bold">فروشندگان</h1>
      <p role="alert" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">مدیریت فروشندگان فقط با دیتابیس Supabase کار می‌کند (پیکربندی نشده).</p></div>;
  }

  const act = async (s: SellerRow, status: string) => {
    const raw = commission[s.id];
    const c = raw === undefined || raw === "" ? null : Number(raw);
    if (c !== null && (!Number.isFinite(c) || c < 0 || c > 100)) { setMsg("کمیسیون باید بین ۰ تا ۱۰۰ باشد."); return; }
    setBusy(s.id); setMsg("");
    const r = await setSellerStatus(client(), s.id, status, c);
    setBusy(null);
    if (r.ok) { setMsg(`«${s.shop_name}» → ${STATUS_FA[status]} (ثبت‌شده در دیتابیس)`); await load(); } else setMsg(`انجام نشد: ${r.message}`);
  };

  return (
    <div className="px-4 sm:px-6 py-8 max-w-5xl text-right" dir="rtl">
      <h1 className="text-2xl font-bold">فروشندگان</h1>
      <p className="mt-1 text-sm text-[var(--secondary)]">تأیید، رد یا تعلیق فروشگاه‌ها. فقط ادمین (در دیتابیس بررسی می‌شود) و هر تغییر ثبت می‌شود.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {["", "pending", "approved", "rejected", "suspended"].map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1.5 text-xs ${filter === f ? "bg-[var(--foreground)] text-[var(--background)]" : "border-[var(--border)]"}`}>
            {f ? STATUS_FA[f] : "همه"}
          </button>
        ))}
      </div>
      {msg && <p role={/^انجام نشد|^کمیسیون/.test(msg) ? "alert" : "status"} className="mt-3 text-sm">{msg}</p>}
      {state === "loading" && <p role="status" className="mt-6 text-sm text-[var(--secondary)]">در حال دریافت…</p>}
      {state === "error" && <p role="alert" className="mt-6 text-sm">دریافت فروشندگان ناموفق بود: {error} <button type="button" className="underline" onClick={() => void load()}>تلاش دوباره</button></p>}
      {state === "ready" && rows.length === 0 && <p className="mt-6 text-sm text-[var(--secondary)]">فروشنده‌ای با این فیلتر وجود ندارد.</p>}
      {state === "ready" && rows.length > 0 && (
        <ul className="mt-6 space-y-3">
          {rows.map((s) => (
            <li key={s.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{s.shop_name} <span className="text-xs font-normal text-[var(--secondary)]">/{s.slug}</span></p>
                <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">{STATUS_FA[s.status] ?? s.status}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--secondary)]">{s.city ?? "—"} · {s.product_count} محصول · کمیسیون فعلی {Number(s.commission_pct)}٪</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-xs">کمیسیون ٪
                  <input type="number" min={0} max={100} step="0.5" dir="ltr" className="mr-2 w-20 rounded-lg border border-[var(--border)] bg-transparent px-2 py-1 text-sm"
                    value={commission[s.id] ?? ""} placeholder={String(Number(s.commission_pct))} onChange={(e) => setCommission((c) => ({ ...c, [s.id]: e.target.value }))} />
                </label>
                {["approved", "rejected", "suspended", "pending"].filter((t) => t !== s.status).map((t) => (
                  <button key={t} type="button" disabled={busy === s.id} onClick={() => void act(s, t)} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs disabled:opacity-50">
                    {t === "approved" ? "تأیید" : t === "rejected" ? "رد" : t === "suspended" ? "تعلیق" : "بازگشت به انتظار"}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
