"use client";

import { ConfirmLogout } from "@/components/ConfirmLogout";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { usePathname, useRouter } from "next/navigation";
import {
  clearAdminSession,
  adminAuthMode,
  getAdminSession,
  refreshAdminSession,
  type AdminSession,
} from "@/lib/admin-auth";

type MenuItem = { href: string; label: string; icon: string };
type MenuGroup = { id: string; title: string; items: MenuItem[] };

/** هسته فروشگاه اول؛ CMS یک گروه جمع‌وجور */
const GROUPS: MenuGroup[] = [
  {
    id: "core",
    title: "فروشگاه",
    items: [
      { href: "/admin/", label: "داشبورد", icon: "⌂" },
      { href: "/admin/products/", label: "محصولات", icon: "▤" },
      { href: "/admin/orders/", label: "سفارش‌ها", icon: "☷" },
      { href: "/admin/sellers/", label: "فروشندگان", icon: "☺" },
      { href: "/admin/comments/", label: "دیدگاه‌ها (دیتابیس)", icon: "💬" },
      { href: "/admin/review/", label: "بازبینی محصولات فروشندگان", icon: "✔" },
      { href: "/admin/categories/", label: "دسته‌ها", icon: "▦" },
      { href: "/admin/outfits/", label: "استایل‌ها", icon: "✦" },
      { href: "/admin/pricing/", label: "قیمت و تخفیف", icon: "%" },
      { href: "/admin/content/", label: "صفحهٔ خانه", icon: "⌂+" },
    ],
  },
  {
    id: "cms",
    title: "محتوا (CMS)",
    items: [
      { href: "/admin/cms/", label: "پیشخوان", icon: "▣" },
      { href: "/admin/cms/pages/", label: "برگه‌ها", icon: "📄" },
      { href: "/admin/cms/posts/", label: "نوشته‌ها", icon: "✎" },
      { href: "/admin/cms/media/", label: "رسانه", icon: "🖼" },
      { href: "/admin/cms/menus/", label: "منوها", icon: "☰" },
      { href: "/admin/cms/tools/", label: "پشتیبان‌گیری", icon: "⇪" },
    ],
  },
  {
    id: "system",
    title: "سیستم",
    items: [
      { href: "/admin/fonts/", label: "فونت", icon: "Aa" },
      { href: "/admin/team/", label: "تیم", icon: "♟" },
      { href: "/admin/updates/", label: "نسخه", icon: "↻" },
      { href: "/admin/cms/settings/", label: "تنظیمات CMS", icon: "⚙" },
      { href: "/admin/cms/comments/", label: "دیدگاه‌ها", icon: "💬" },
      { href: "/admin/cms/categories/", label: "دستهٔ نوشته", icon: "🏷" },
    ],
  },
];

/** Supabase mode: the legacy browser-only CMS (/admin/cms/*) is hidden from the menu (the Supabase CMS replaces it). */
const LEGACY_LOCAL_PREFIX = "/admin/cms/";
const groupsFor = (supabase: boolean): MenuGroup[] =>
  supabase
    ? GROUPS.filter((g) => g.id !== "cms").map((g) => ({ ...g, items: g.items.filter((i) => !i.href.startsWith(LEGACY_LOCAL_PREFIX)) }))
    : GROUPS;

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [open, setOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    system: true,
  });

  const isLoginPage =
    !!pathname &&
    (pathname.includes("/admin/login") || pathname.endsWith("/login"));

  useEffect(() => {
    let alive = true;
    // Supabase mode: re-validated with the server (JWT + profiles.role); local demo mode: demo session only.
    void refreshAdminSession().then((s) => {
      if (!alive) return;
      const ok = s != null;
      setAuthed(ok);
      setSession(getAdminSession());
      setReady(true);
      if (!ok && !isLoginPage) router.replace("/admin/login/");
      if (ok && isLoginPage) router.replace("/admin/");
    });
    return () => {
      alive = false;
    };
  }, [router, isLoginPage]);

  // Supabase mode: role changes, sign-out in another tab and token expiry are noticed by re-validating with the server on
  // focus / when the tab becomes visible and every 5 minutes. Fails CLOSED: if the check cannot confirm an admin, the panel
  // is left (a flaky network therefore also means signing in again).
  useEffect(() => {
    if (adminAuthMode() !== "supabase" || isLoginPage) return;
    let alive = true;
    const recheck = () => {
      void refreshAdminSession().then((s) => {
        if (!alive || s) return;
        setAuthed(false);
        router.replace("/admin/login/");
      });
    };
    const onVisible = () => { if (document.visibilityState === "visible") recheck(); };
    const timer = window.setInterval(recheck, 5 * 60_000);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, isLoginPage]);

  if (!ready) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm text-[var(--secondary)]"
        dir="rtl"
      >
        در حال بررسی ورود…
      </div>
    );
  }

  if (isLoginPage) return <>{children}</>;
  if (!authed) return null;

  const isActive = (href: string) => {
    if (href === "/admin/") {
      return (
        pathname === "/admin" ||
        pathname === "/admin/" ||
        pathname?.endsWith("/admin") ||
        pathname?.endsWith("/admin/")
      );
    }
    return pathname?.includes(href.replace(/\/$/, "")) ?? false;
  };

  return (
    <div className="min-h-screen flex bg-[var(--background)]" dir="rtl">
      <aside
        className={`shrink-0 border-l border-[var(--border)] bg-[var(--card)] transition-all ${
          open ? "w-56" : "w-14"
        }`}
      >
        <div className="sticky top-0 flex h-screen flex-col">
          <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-3">
            {open && (
              <div className="flex items-center gap-2">
                <BrandLogo decorative height={24} />
                <div>
                <span className="text-sm font-bold block">ادمین ستچی</span>
                {session && (
                  <span className="text-[10px] text-[var(--secondary)]" dir="ltr">
                    {session.role === "owner" ? "مالک" : "ادمین"} · @{session.username}
                  </span>
                )}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded-lg p-2 text-sm hover:bg-[var(--muted)]"
              aria-label={open ? "جمع کردن منو" : "باز کردن منو"}
            >
              {open ? "«" : "»"}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto py-2">
            {groupsFor(adminAuthMode() === "supabase").map((group) => {
              const isCollapsed = open && collapsed[group.id];
              return (
                <div key={group.id} className="mb-2">
                  {open && (
                    <button
                      type="button"
                      className="mx-2 mb-1 flex w-[calc(100%-1rem)] items-center justify-between rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--secondary)] hover:bg-[var(--muted)]"
                      onClick={() =>
                        setCollapsed((c) => ({ ...c, [group.id]: !c[group.id] }))
                      }
                    >
                      <span>{group.title}</span>
                      <span>{isCollapsed ? "+" : "−"}</span>
                    </button>
                  )}
                  {!isCollapsed &&
                    group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`mx-2 mb-0.5 flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${
                          isActive(item.href)
                            ? "bg-[var(--foreground)] text-[var(--background)]"
                            : "hover:bg-[var(--muted)]"
                        }`}
                        title={item.label}
                      >
                        <span className="w-5 text-center">{item.icon}</span>
                        {open && <span>{item.label}</span>}
                      </Link>
                    ))}
                </div>
              );
            })}
          </nav>

          <div className="border-t border-[var(--border)] p-3 space-y-2">
            <Link
              href="/"
              className="block rounded-xl px-3 py-2 text-xs text-[var(--secondary)] hover:bg-[var(--muted)]"
            >
              {open ? "← بازگشت به سایت" : "⌂"}
            </Link>
            <ConfirmLogout
              onConfirm={() => {
                clearAdminSession();
                router.replace("/admin/login/");
              }}
              className="w-full rounded-xl bg-[#b42318] px-3 py-2 text-xs font-semibold text-white hover:bg-[#912018] text-right"
            >
              {open ? "خروج" : "⎋"}
            </ConfirmLogout>
          </div>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">
        <p role="note" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          {adminAuthMode() === "supabase"
            ? "ورود با Supabase Auth و نقش دیتابیس بررسی شد. داشبورد، محصولات، دسته‌ها، قیمت‌ها، فروشندگان، سفارش‌ها، تیم، صفحهٔ خانه/فونت، استایل‌ها و نظرات در دیتابیس ذخیره می‌شوند. «نسخه‌ها و پشتیبان محلی» و صفحه‌های قدیمی /admin/cms/* فقط روی همین مرورگر (نمایشی) کار می‌کنند و به بازدیدکنندگان نمی‌رسند."
            : "حالت نمایشی: ورود و دسترسی ادمین فقط در همین مرورگر بررسی می‌شود و مرز امنیتی واقعی نیست. برای انتشار واقعی، Supabase را تنظیم کن (Supabase Auth + RLS)."}
        </p>
        {adminAuthMode() === "supabase" && pathname.startsWith(LEGACY_LOCAL_PREFIX) && (
          <p role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs text-red-900">
            این بخش قدیمی است: داده‌هایش فقط در همین مرورگر ذخیره می‌شود و برای هیچ بازدیدکننده‌ای منتشر نمی‌شود. برای محتوای واقعی از «صفحهٔ خانه» و CMS دیتابیس استفاده کن.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
