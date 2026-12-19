"use client";

import { BrandLogo } from "@/components/BrandLogo";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/PasswordField";
import { adminAuthMode, localOwnerProvisioned, loginAdmin, setAdminSession, type AdminLoginResult } from "@/lib/admin-auth";

/** Generic on purpose: never says whether the user name, the password or the role was the problem. */
const MESSAGES: Record<Exclude<AdminLoginResult, { ok: true }>["reason"], string> = {
  empty: "نام کاربری و رمز عبور را وارد کن.",
  invalid: "نام کاربری یا رمز اشتباه است.",
  network: "ارتباط با سرور برقرار نشد؛ اینترنت را بررسی کن و دوباره تلاش کن.",
  not_configured: "اتصال به سرور پیکربندی نشده است.",
  unavailable: "تعداد تلاش‌ها زیاد بود؛ کمی بعد دوباره امتحان کن.",
};

/**
 * ورود ادمین — فقط با آدرس دستی: <سایت>/admin/login/ (از منوی عمومی لینک نمی‌شود).
 * حالت Supabase: ورود با ایمیل و رمز Supabase Auth و نقش از `profiles.role`.
 * حالت نمایشی (بدون Supabase): حساب محلی همین مرورگر؛ مرز امنیتی نیست.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"supabase" | "local">("local");
  const [needsLocalSetup, setNeedsLocalSetup] = useState(false);

  useEffect(() => {
    const m = adminAuthMode();
    setMode(m);
    setNeedsLocalSetup(m === "local" && !localOwnerProvisioned());
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    const res = await loginAdmin(username, password).catch((): AdminLoginResult => ({ ok: false, reason: "invalid" }));
    setLoading(false);
    if (!res.ok) {
      setError(MESSAGES[res.reason]);
      return;
    }
    setAdminSession(res.session);
    router.replace("/admin/");
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center px-4 py-16" dir="rtl">
      <BrandLogo className="mb-4" height={56} />
      <h1 className="mb-2 text-2xl font-bold">پنل مدیریت</h1>
      <p className="mb-8 text-sm text-[var(--secondary)]">دسترسی محدود</p>

      {mode === "local" && (
        <p role="note" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          حالت نمایشی (Supabase تنظیم نشده): ورود فقط در همین مرورگر بررسی می‌شود و امنیت واقعی ندارد.
          {needsLocalSetup && " هنوز در این مرورگر رمز مالک تنظیم نشده؛ راهنما: SETUP-FA.md ← «ورود ادمین»."}
        </p>
      )}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <input
          type="text"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={mode === "supabase" ? "ایمیل" : "نام کاربری"}
          aria-label={mode === "supabase" ? "ایمیل" : "نام کاربری"}
          dir="ltr"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm"
        />
        <PasswordField
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="رمز عبور"
          aria-label="رمز عبور"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm"
        />
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-full bg-[var(--foreground)] py-3 text-sm text-[var(--background)] disabled:opacity-60"
        >
          {loading ? "..." : "ورود"}
        </button>
      </form>
    </div>
  );
}
