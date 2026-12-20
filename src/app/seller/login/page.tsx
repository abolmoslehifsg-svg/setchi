"use client";

import Link from "next/link";

export default function Page() {
  return (
    <div dir="rtl" className="mx-auto max-w-md py-10">
      <h1 className="mb-2 text-2xl font-bold">ورود فروشنده</h1>
      <p className="mb-6 text-sm text-[var(--secondary)]">فروشندگان با همان حساب کاربری سایت وارد می‌شوند؛ دسترسی پنل بر اساس فروشگاه تأییدشده‌ی حساب تو در پایگاه داده تعیین می‌شود.</p>
      <Link href="/auth/login/?next=/seller/dashboard/" className="btn btn-primary inline-flex min-h-11 items-center px-6 text-sm">ورود به حساب</Link>
      <p className="mt-4 text-sm">فروشگاه نداری؟ <Link href="/seller/register/" className="text-link">ثبت‌نام فروشنده</Link></p>
    </div>
  );
}
