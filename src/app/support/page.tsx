"use client";

import Link from "next/link";
import { useContactSettings } from "@/lib/use-contact-settings";

export default function SupportPage() {
  const { telegramUrl: tg } = useContactSettings();

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 lg:py-16" dir="rtl">
      <h1 className="text-3xl font-bold mb-4">پشتیبانی</h1>
      <ul className="space-y-3 text-sm">
        {tg && (
          <li>
            <a href={tg} target="_blank" rel="noopener noreferrer" className="text-link">
              پیام در تلگرام
            </a>
          </li>
        )}
        <li>
          <Link href="/contact/" className="text-link">
            ارتباط با ما
          </Link>
        </li>
        <li>
          <Link href="/collaborate/" className="text-link">
            همکاری با تأمین‌کننده
          </Link>
        </li>
      </ul>
    </div>
  );
}
