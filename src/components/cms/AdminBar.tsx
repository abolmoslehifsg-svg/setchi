"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getAdminSession, isAdminLoggedIn } from "@/lib/admin-auth";

/** نوار بالای سایت مثل Admin Bar وردپرس */
export function AdminBar() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [user, setUser] = useState("");

  useEffect(() => {
    if (pathname?.includes("/admin")) {
      setShow(false);
      return;
    }
    if (isAdminLoggedIn()) {
      setShow(true);
      setUser(getAdminSession()?.username || "admin");
    } else setShow(false);
  }, [pathname]);

  if (!show) return null;

  return (
    <div
      className="sticky top-0 z-[60] flex h-8 items-center gap-3 bg-[#1d2327] px-3 text-xs text-white"
      dir="rtl"
    >
      <Link href="/admin/" className="font-medium hover:text-[#72aee6]">
        ستچی
      </Link>
      <Link href="/admin/cms/" className="hover:text-[#72aee6]">
        پیشخوان
      </Link>
      <Link href="/admin/cms/pages/" className="hidden sm:inline hover:text-[#72aee6]">
        برگه‌ها
      </Link>
      <Link href="/admin/cms/posts/" className="hidden sm:inline hover:text-[#72aee6]">
        نوشته‌ها
      </Link>
      <Link href="/admin/cms/media/" className="hidden md:inline hover:text-[#72aee6]">
        رسانه
      </Link>
      <span className="mr-auto opacity-70">@{user}</span>
      <Link href="/admin/cms/settings/" className="hover:text-[#72aee6]">
        تنظیمات
      </Link>
    </div>
  );
}
