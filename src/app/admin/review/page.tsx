"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "@/components/SafeImage";
import { getSupabase } from "@/lib/supabase/client";
import { listPendingProducts, reviewProduct, type PendingProduct } from "@/lib/marketplace/admin-review-client";
import type { SellerClient } from "@/lib/seller/client";
import { dateFa } from "@/lib/seller/format";

const client = () => getSupabase() as unknown as SellerClient | null;

export default function AdminReview() {
  const [rows, setRows] = useState<PendingProduct[] | null>(null);
  const [err, setErr] = useState("");
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const r = await listPendingProducts(client());
    if (r.ok) { setRows(r.products); setErr(""); } else setErr(r.message);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, approve: boolean) => {
    setBusy(id); setErr("");
    const r = await reviewProduct(client(), id, approve, note);
    setBusy("");
    if (!r.ok) { setErr(r.message); return; }
    setRejecting(null); setNote("");
    void load();
  };

  return (
    <div dir="rtl">
      <h1 className="mb-1 text-2xl font-bold">بازبینی محصولات فروشندگان</h1>
      <p className="mb-4 text-sm text-[var(--secondary)]">محصولات در انتظار تأیید. رد کردن نیازمند دلیل است و برای فروشنده نمایش داده می‌شود.</p>
      {err && <p role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{err}</p>}
      {!rows && !err && <p role="status">در حال بارگذاری…</p>}
      {rows && rows.length === 0 && <p role="status" className="rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">محصولی در انتظار بازبینی نیست.</p>}
      <ul className="space-y-3">
        {rows?.map((p) => (
          <li key={p.id} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="flex gap-3">
              <span className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--muted)]">{p.image_url && <Image src={p.image_url} alt="" fill className="object-cover" sizes="80px" />}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.title_fa}</p>
                <p className="text-xs text-[var(--secondary)]">{p.seller_name ?? "—"} · {dateFa(p.updated_at)}</p>
                {p.description_fa && <p className="mt-1 line-clamp-3 text-sm">{p.description_fa}</p>}
              </div>
            </div>
            {rejecting === p.id ? (
              <div className="mt-3 space-y-2">
                <label className="block text-xs">دلیل رد<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="mt-1 h-20 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 text-sm" /></label>
                <div className="flex gap-2">
                  <button type="button" disabled={busy === p.id || !note.trim()} onClick={() => act(p.id, false)} className="btn btn-primary min-h-11 px-4 text-xs disabled:opacity-50">تأیید رد</button>
                  <button type="button" onClick={() => { setRejecting(null); setNote(""); }} className="btn btn-ghost min-h-11 px-4 text-xs">انصراف</button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy === p.id} onClick={() => act(p.id, true)} className="btn btn-cta min-h-11 px-4 text-xs disabled:opacity-50">تأیید و انتشار</button>
                <button type="button" onClick={() => { setRejecting(p.id); setNote(""); }} className="btn btn-ghost min-h-11 px-4 text-xs">رد</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
