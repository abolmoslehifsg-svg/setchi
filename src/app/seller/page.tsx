"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/**
 * `/seller` has no content of its own: it forwards to the existing dashboard. Authentication is NOT handled here —
 * the dashboard is wrapped by SellerGate (seller layout), which sends signed-out visitors to the login page and
 * keeps every existing permission check. Client-side redirect because the site is a static export.
 */
export default function SellerIndexPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/seller/dashboard/");
  }, [router]);
  return (
    <p className="p-8 text-center text-sm text-[var(--secondary)]" role="status">
      در حال انتقال به مرکز فروشنده…{" "}
      <Link href="/seller/dashboard/" className="underline">اگر منتقل نشدید اینجا بزنید</Link>
    </p>
  );
}
