"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  countByStatus,
  ensureSamplePage,
  loadMedia,
  loadPages,
  loadPosts,
  loadSettings,
  loadTerms,
  upsertPost,
} from "@/lib/cms/storage";
import { emptyPost } from "@/lib/cms/types";

export default function CmsDashboard() {
  const [stats, setStats] = useState({
    pages: 0,
    posts: 0,
    media: 0,
    cats: 0,
    publishP: 0,
    draftP: 0,
    publishPo: 0,
    draftPo: 0,
  });
  const [title, setTitle] = useState("");
  const [quickMsg, setQuickMsg] = useState("");
  const [siteTitle, setSiteTitle] = useState("");

  const refresh = () => {
    ensureSamplePage();
    const pages = loadPages().filter((p) => p.status !== "trash");
    const posts = loadPosts().filter((p) => p.status !== "trash");
    const pc = countByStatus(loadPages());
    const poc = countByStatus(loadPosts());
    setStats({
      pages: pages.length,
      posts: posts.length,
      media: loadMedia().length,
      cats: loadTerms().filter((t) => t.taxonomy === "category").length,
      publishP: pc.publish,
      draftP: pc.draft,
      publishPo: poc.publish,
      draftPo: poc.draft,
    });
    setSiteTitle(loadSettings().siteTitle);
  };

  useEffect(() => {
    refresh();
  }, []);

  const quickDraft = () => {
    if (!title.trim()) return;
    const p = emptyPost({ title: title.trim(), status: "draft" });
    upsertPost(p, { revision: false });
    setTitle("");
    setQuickMsg("پیش‌نویس ذخیره شد");
    refresh();
    setTimeout(() => setQuickMsg(""), 2000);
  };

  return (
    <div className="max-w-5xl" dir="rtl">
      <div className="mb-8">
        <p className="text-xs tracking-widest text-[var(--accent)] uppercase mb-1">Dashboard</p>
        <h1 className="text-2xl font-bold">پیشخوان</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          {siteTitle} — مدیریت محتوا شبیه وردپرس (ذخیره محلی مرورگر)
        </p>
      </div>

      <section className="mb-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-semibold mb-4">در یک نگاه</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <Glance href="/admin/cms/pages/" label="برگه" n={stats.pages} sub={`${stats.publishP} منتشر · ${stats.draftP} پیش‌نویس`} />
          <Glance href="/admin/cms/posts/" label="نوشته" n={stats.posts} sub={`${stats.publishPo} منتشر · ${stats.draftPo} پیش‌نویس`} />
          <Glance href="/admin/cms/media/" label="رسانه" n={stats.media} sub="فایل در کتابخانه" />
          <Glance href="/admin/cms/categories/" label="دسته" n={stats.cats} sub="طبقه‌بندی نوشته" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
          <h2 className="font-semibold mb-3">پیش‌نویس سریع</h2>
          <input
            className="mb-3 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            placeholder="عنوان نوشته"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && quickDraft()}
          />
          <button type="button" onClick={quickDraft} className="btn btn-cta px-4 py-2 text-sm">
            ذخیره پیش‌نویس
          </button>
          {quickMsg && <p className="mt-2 text-xs text-green-700">{quickMsg}</p>}
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
          <h2 className="font-semibold mb-3">میانبرها</h2>
          <ul className="space-y-2 text-sm">
            <li>
              <Link className="text-link" href="/admin/cms/pages/">برگه‌ها</Link>
              {" · "}
              <Link className="text-link" href="/admin/cms/posts/">نوشته‌ها</Link>
            </li>
            <li>
              <Link className="text-link" href="/admin/cms/media/">رسانه</Link>
              {" · "}
              <Link className="text-link" href="/admin/cms/menus/">فهرست‌ها</Link>
            </li>
            <li>
              <Link className="text-link" href="/admin/cms/settings/">تنظیمات</Link>
              {" · "}
              <Link className="text-link" href="/admin/cms/tools/">خروجی / ورودی</Link>
            </li>
          </ul>
        </section>
      </div>

      <p className="mt-8 text-xs text-[var(--secondary)] leading-6">
        قبل از تعویض دستگاه از «ابزارها → خروجی» پشتیبان بگیر.
      </p>
    </div>
  );
}

function Glance({
  href,
  label,
  n,
  sub,
}: {
  href: string;
  label: string;
  n: number;
  sub: string;
}) {
  return (
    <Link href={href} className="rounded-xl bg-[var(--muted)]/50 p-3 hover:bg-[var(--muted)]">
      <p className="text-2xl font-bold tabular-nums">{n}</p>
      <p className="font-medium">{label}</p>
      <p className="text-[10px] text-[var(--secondary)] mt-1">{sub}</p>
    </Link>
  );
}
