"use client";
import Link from "next/link";

export default function AdminLogisticsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10" dir="rtl">
      <h1 className="text-2xl font-bold mb-2">لجستیک SETCHI</h1>
      <p role="status" className="text-sm text-[var(--secondary)]">
        این بخش هنوز پیاده‌سازی نشده است و داده‌ای نمایش نمی‌دهد (درگاه پرداخت، تسویه و ارسال هنوز وجود ندارند). برای مشاهدهٔ سفارش‌های واقعی به 
        <Link href="/admin/orders/" className="underline">
          سفارش‌ها
        </Link>{" "}
        مراجعه کنید.
      </p>
    </div>
  );
}
