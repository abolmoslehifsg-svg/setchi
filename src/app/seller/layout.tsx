"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const NAV = [
  { href: "/seller/dashboard/", label: "داشبورد" },
  { href: "/seller/products/", label: "محصولات" },
  { href: "/seller/orders/", label: "سفارش‌ها" },
  { href: "/seller/settings/", label: "تنظیمات" },
];
export default function SellerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.includes("/login") || pathname?.includes("/register")) return <>{children}</>;
  return (
    <div className="min-h-screen" dir="rtl">
      <header className="border-b border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href="/seller/dashboard/" className="font-bold">Seller Center</Link>
          <nav className="flex flex-wrap gap-2 text-sm">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-full px-3 py-1.5 hover:bg-[var(--muted)]">{n.label}</Link>
            ))}
          </nav>
          <Link href="/" className="mr-auto text-xs text-[var(--secondary)]">← سایت</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
