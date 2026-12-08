"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadSiteContent } from "@/lib/site-content";

export default function CollaboratePage() {
  const [tg, setTg] = useState("");
  useEffect(() => {
    setTg(loadSiteContent().telegramUrl || "");
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 lg:py-16" dir="rtl">
      <p className="text-xs tracking-widest text-[var(--accent)] uppercase mb-2">Partners</p>
      <h1 className="text-3xl font-bold mb-3">همکاری با ستچی</h1>
      <p className="text-[var(--secondary)] leading-relaxed mb-8">
        ستچی فروشگاه تک‌فروشنده نیست؛ تمرکز روی کشف استایل و معرفی محصول در ترکیب واقعی است.
        در فاز آزمایشی، همکاری دستی با تعداد محدود فروشنده انجام می‌شود.
      </p>
      <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-bold mb-3">شرایط فاز آزمایشی (پایلوت)</h2>
        <ol className="list-decimal pr-5 space-y-2 text-sm text-[var(--secondary)]">
          <li>ارسال مشخصات برند، نمونه عکس، قیمت و موجودی تقریبی</li>
          <li>تأیید کیفیت و سبک توسط تیم ستچی</li>
          <li>ثبت محصول در کاتالوگ و اتصال به چند استایل</li>
          <li>سفارش‌ها دستی هماهنگ می‌شوند؛ کمیسیون در قرارداد پایلوت مشخص می‌شود</li>
        </ol>
      </section>
      <div className="flex flex-wrap gap-3">
        {tg ? (
          <a href={tg} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[var(--foreground)] px-6 py-3 text-sm text-[var(--background)]">
            پیام همکاری در تلگرام
          </a>
        ) : (
          <Link href="/contact/" className="rounded-full bg-[var(--foreground)] px-6 py-3 text-sm text-[var(--background)]">
            تماس
          </Link>
        )}
        <Link href="/support/" className="rounded-full border border-[var(--border)] px-6 py-3 text-sm">
          پشتیبانی
        </Link>
      </div>
    </div>
  );
}
