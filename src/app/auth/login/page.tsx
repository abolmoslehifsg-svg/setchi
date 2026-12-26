"use client";

import { BrandLogo } from "@/components/BrandLogo";
import { PasswordField } from "@/components/PasswordField";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authMode, loginCustomer } from "@/lib/customer-auth";
import { hasLegacyLocalAccounts } from "@/lib/user-auth";
import { safeNextPath } from "@/lib/safe-next";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const real = authMode() === "supabase";
  const [legacy, setLegacy] = useState(false);
  useEffect(() => setLegacy(real && hasLegacyLocalAccounts()), [real]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await loginCustomer(real ? { email: username, password } : { username, password });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "ورود ناموفق");
      return;
    }
    router.push(safeNextPath(new URLSearchParams(window.location.search).get("next")));
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16" dir="rtl">
      <div className="mb-8 text-center">
        <BrandLogo className="mx-auto mb-4" height={64} />
        <h1 className="text-3xl font-bold">ورود</h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          به حساب کاربری‌ات وارد شو تا استایل و علاقه‌مندی‌ها ذخیره بمانند.
        </p>
      </div>

      <form onSubmit={handleLogin} className="space-y-5">
        <div>
          <label className="mb-1.5 block text-sm font-medium">{real ? "ایمیل" : "نام کاربری"}</label>
          <input
            type={real ? "email" : "text"}
            required
            autoComplete={real ? "email" : "username"}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder={real ? "you@example.com" : "username"}
            dir="ltr"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium">رمز عبور</label>
          <PasswordField
            
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder="••••••••"
            dir="ltr"
          />
        </div>

        {legacy && (
          <p className="rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-800" role="note">
            حساب‌های آزمایشی قدیمیِ ذخیره‌شده در همین مرورگر به سرور واقعی متصل نیستند و با آن‌ها نمی‌شود وارد شد.
            برای خرید واقعی با ایمیل <Link href="/auth/register/" className="underline">ثبت‌نام کن</Link>؛ سبد خریدت حفظ می‌شود.
          </p>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600" role="alert">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn btn-cta w-full py-3.5 text-sm disabled:opacity-60"
        >
          {loading ? "..." : "ورود"}
        </button>
      </form>

      {real && <p className="mt-6 text-center text-sm"><Link href="/auth/forgot/" className="underline">رمزت را فراموش کرده‌ای؟</Link></p>}
      <p className="mt-8 text-center text-sm text-[var(--secondary)]">
        حساب نداری؟{" "}
        <Link href="/auth/register/" className="text-link font-medium">
          ثبت‌نام
        </Link>
      </p>
    </div>
  );
}
