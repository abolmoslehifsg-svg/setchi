"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ensureSamplePage,
  loadMedia,
  loadMenus,
  loadPages,
  loadPosts,
} from "@/lib/cms/storage";

export default function CmsDashboard() {
  const [pages, setPages] = useState(0);
  const [posts, setPosts] = useState(0);
  const [media, setMedia] = useState(0);
  const [menus, setMenus] = useState(0);

  useEffect(() => {
    ensureSamplePage();
    setPages(loadPages().length);
    setPosts(loadPosts().length);
    setMedia(loadMedia().length);
    setMenus(loadMenus().length);
  }, []);

  const cards = [
    { href: "/admin/cms/pages/", title: "برگه‌ها", count: pages, desc: "صفحات ثابت مثل درباره، قوانین" },
    { href: "/admin/cms/posts/", title: "نوشته‌ها", count: posts, desc: "بلاگ / راهنما / ادیتوریال" },
    { href: "/admin/cms/media/", title: "رسانه", count: media, desc: "کتابخانه تصاویر" },
    { href: "/admin/cms/menus/", title: "فهرست‌ها", count: menus, desc: "منوی هدر و فوتر" },
  ];

  return (
    <div className="max-w-4xl" dir="rtl">
      <div className="mb-8">
        <p className="text-xs tracking-widest text-[var(--accent)] uppercase mb-1">CMS</p>
        <h1 className="text-2xl font-bold">سیستم محتوا (شبیه وردپرس)</h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          برگه، نوشته، رسانه و منو — همه در همین مرورگر ذخیره می‌شوند (بدون سرور).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 hover:border-[var(--accent)] transition-colors"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold text-lg">{c.title}</h2>
              <span className="text-2xl font-bold tabular-nums">{c.count}</span>
            </div>
            <p className="mt-2 text-sm text-[var(--secondary)]">{c.desc}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8 rounded-2xl border border-dashed border-[var(--border)] p-5 text-sm text-[var(--secondary)]">
        <p className="font-medium text-[var(--foreground)] mb-2">محدودیت مهم</p>
        <ul className="list-disc pr-5 space-y-1">
          <li>وردپرس واقعی PHP + دیتابیس می‌خواهد؛ ستچی روی GitHub Pages استاتیک است.</li>
          <li>این CMS داده را در localStorage نگه می‌دارد.</li>
          <li>صفحات منتشرشده: <code className="text-xs" dir="ltr">/page-view/?slug=...</code></li>
        </ul>
      </div>
    </div>
  );
}
