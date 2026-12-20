"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SellerGate } from "@/components/seller/SellerGate";

const NAV = [
  { href: "/seller/dashboard/", label: "داشبورد" },
  { href: "/seller/products/", label: "محصولات" },
  { href: "/seller/orders/", label: "سفارش‌ها" },
  { href: "/seller/settings/", label: "فروشگاه" },
];
export default function SellerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (pathname.includes("/login") || pathname.includes("/register")) return <>{children}</>;
  return (
    <div className="min-h-screen" dir="rtl">
      <header className="border-b border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/seller/dashboard/" className="font-bold">Seller Center</Link>
          <nav className="flex flex-wrap gap-1 text-sm" aria-label="منوی فروشنده">
            {NAV.map((n) => {
              const on = pathname.startsWith(n.href.slice(0, -1));
              return (
                <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined}
                  className={`min-h-11 inline-flex items-center rounded-full px-4 ${on ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "hover:bg-[var(--muted)]"}`}>{n.label}</Link>
              );
            })}
          </nav>
          <Link href="/" className="mr-auto text-xs text-[var(--secondary)]">← سایت</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <SellerGate>{children}</SellerGate>
      </main>
    </div>
  );
}
