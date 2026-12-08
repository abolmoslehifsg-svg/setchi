"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { marketplaceReady } from "@/lib/marketplace/auth";
import { getMySeller } from "@/lib/marketplace/sellers";
import type { Seller } from "@/lib/marketplace/types";
import { MARKETPLACE } from "@/lib/marketplace/config";

export default function SellerDashboard() {
  const [seller, setSeller] = useState<Seller | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(marketplaceReady());
    getMySeller().then(setSeller).catch(() => setSeller(null));
  }, []);

  if (!ready) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900" dir="rtl">
        <p className="font-bold mb-2">Supabase هنوز وصل نیست</p>
        <p>schema.sql و rls.sql را در Supabase اجرا کن و env را پر کن.</p>
        <Link href="/collaborate/" className="inline-block mt-4 text-link">همکاری آزمایشی</Link>
      </div>
    );
  }

  if (!seller) {
    return (
      <div dir="rtl">
        <h1 className="text-2xl font-bold mb-2">هنوز فروشگاهی ثبت نکردی</h1>
        <Link href="/seller/register/" className="text-link">ثبت‌نام فروشنده</Link>
      </div>
    );
  }

  return (
    <div dir="rtl">
      <h1 className="text-2xl font-bold mb-1">{seller.shop_name}</h1>
      <p className="text-sm text-[var(--secondary)] mb-6">
        وضعیت: {seller.status} · کمیسیون {MARKETPLACE.defaultCommissionPct}%
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/seller/products/" className="rounded-2xl border border-[var(--border)] p-5">محصولات</Link>
        <Link href="/seller/orders/" className="rounded-2xl border border-[var(--border)] p-5">سفارش‌ها</Link>
        <Link href="/seller/settings/" className="rounded-2xl border border-[var(--border)] p-5">تنظیمات</Link>
      </div>
    </div>
  );
}
