"use client";
import Link from "next/link";
export default function Page() {
  return (
    <div dir="rtl">
      <h1 className="text-2xl font-bold mb-2">ورود فروشنده</h1>
      <p className="text-sm text-[var(--secondary)]">اسکلت Seller Center — پس از اتصال Supabase تکمیل می‌شود.</p>
      <Link href="/auth/login/" className="text-link">ورود حساب</Link>
    </div>
  );
}
