"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { getMySeller } from "@/lib/marketplace/sellers";
import type { Seller } from "@/lib/marketplace/types";
import type { SellerClient } from "@/lib/seller/client";

type Access =
  | { state: "loading" }
  | { state: "unconfigured" | "anon" | "none" | "error" }
  | { state: "blocked"; seller: Seller }
  | { state: "ok"; seller: Seller };

const Ctx = createContext<{ seller: Seller; client: SellerClient } | null>(null);
/** Only usable below <SellerGate>: the gate guarantees an approved seller record and a configured client. */
export function useSeller() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSeller must be used inside <SellerGate>");
  return v;
}

/**
 * UI gate only. Real authorization happens in the database (RLS + seller_* functions derive the seller from auth.uid()),
 * so bypassing this component gives nobody any data. The role shown here comes from the `sellers` row, never from localStorage.
 */
export function SellerGate({ children }: { children: ReactNode }) {
  const [a, setA] = useState<Access>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!isSupabaseConfigured()) return alive && setA({ state: "unconfigured" });
      const sb = getSupabase();
      if (!sb) return alive && setA({ state: "unconfigured" });
      try {
        const { data } = await sb.auth.getUser();
        if (!data.user) return alive && setA({ state: "anon" });
        const seller = await getMySeller();
        if (!alive) return;
        if (!seller) setA({ state: "none" });
        else setA(seller.status === "approved" ? { state: "ok", seller } : { state: "blocked", seller });
      } catch {
        if (alive) setA({ state: "error" });
      }
    };
    void run();
    const sub = getSupabase()?.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" || ev === "SIGNED_IN") void run(); });
    return () => { alive = false; sub?.data.subscription.unsubscribe(); };
  }, []);

  if (a.state === "loading") return <p className="py-16 text-center text-[var(--secondary)]" role="status">در حال بررسی دسترسی…</p>;
  if (a.state === "ok") {
    const client = getSupabase() as unknown as SellerClient;
    return <Ctx.Provider value={{ seller: a.seller, client }}>{children}</Ctx.Provider>;
  }
  const box = "mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-center";
  return (
    <div className={box} role="alert">
      {a.state === "unconfigured" && <p>اتصال به Supabase پیکربندی نشده است؛ Seller Center بدون دیتابیس کار نمی‌کند.</p>}
      {a.state === "error" && <p>بررسی دسترسی ناموفق بود. اینترنت را بررسی کن و صفحه را دوباره باز کن.</p>}
      {a.state === "anon" && (
        <>
          <p className="font-semibold">برای ورود به Seller Center وارد حساب شو.</p>
          <Link href="/auth/login/?next=/seller/dashboard/" className="btn btn-primary mt-4 inline-flex px-6 py-2.5">ورود</Link>
        </>
      )}
      {a.state === "none" && (
        <>
          <p className="font-semibold">این حساب فروشگاهی ندارد.</p>
          <p className="mt-1 text-sm text-[var(--secondary)]">دسترسی فروشنده فقط پس از ثبت درخواست و تأیید مدیر فعال می‌شود.</p>
          <Link href="/seller/register/" className="btn btn-primary mt-4 inline-flex px-6 py-2.5">ثبت‌نام فروشنده</Link>
        </>
      )}
      {a.state === "blocked" && (
        <>
          <p className="font-semibold">فروشگاه «{a.seller.shop_name}» هنوز فعال نیست.</p>
          <p className="mt-1 text-sm text-[var(--secondary)]">
            {a.seller.status === "pending" ? "درخواست تو در انتظار تأیید مدیر است." : a.seller.status === "rejected" ? "درخواست رد شده است؛ با پشتیبانی تماس بگیر." : "فروشگاه تعلیق شده است؛ با پشتیبانی تماس بگیر."}
          </p>
        </>
      )}
    </div>
  );
}
