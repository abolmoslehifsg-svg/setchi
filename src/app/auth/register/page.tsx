"use client";

import { BrandLogo } from "@/components/BrandLogo";
import { PasswordField } from "@/components/PasswordField";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authMode, registerCustomer } from "@/lib/customer-auth";
import { hasLegacyLocalAccounts } from "@/lib/user-auth";
import { safeNextPath } from "@/lib/safe-next";

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  const real = authMode() === "supabase";
  const [legacy, setLegacy] = useState(false);
  useEffect(() => setLegacy(real && hasLegacyLocalAccounts()), [real]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password !== password2) {
      setError("رمز و تکرار آن یکسان نیست");
      return;
    }

    setLoading(true);
    const res = await registerCustomer({
      ...(real ? { email: username } : { username }),
      password,
      displayName: displayName || username,
    });
    setLoading(false);

    if (!res.ok) {
      setError(res.error || "ثبت‌نام ناموفق");
      return;
    }
    if (res.needsEmailConfirmation) {
      setConfirmSent(true); // no session yet: never pretend the user is logged in
      return;
    }

    router.push(safeNextPath(new URLSearchParams(window.location.search).get("next")));
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16" dir="rtl">
      <div className="text-center mb-10">
        <BrandLogo className="mx-auto mb-4" height={64} />
        <h1 className="text-3xl font-bold">ثبت‌نام</h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          حساب بساز تا کمد و علاقه‌مندی‌هایت ذخیره شوند.
        </p>
      </div>

      {confirmSent ? (
        <div className="rounded-xl bg-green-50 px-4 py-4 text-sm text-green-800" role="status">
          ثبت‌نام انجام شد. لینک تأیید به ایمیلت ارسال شد؛ بعد از تأیید، <Link href="/auth/login/" className="underline">وارد شو</Link>.
        </div>
      ) : (
      <form onSubmit={handleRegister} className="space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1.5">نام نمایشی</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder="مثلاً علی"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">{real ? "ایمیل" : "نام کاربری"}</label>
          <input
            type={real ? "email" : "text"}
            required
            autoComplete={real ? "email" : "username"}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder={real ? "you@example.com" : "ali_style"}
            dir="ltr"
          />
          {!real && <p className="mt-1 text-xs text-[var(--secondary)]">حداقل ۳ کاراکتر · لاتین</p>}
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">رمز عبور</label>
          <PasswordField
            
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder="حداقل ۶ کاراکتر"
            dir="ltr"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">تکرار رمز</label>
          <PasswordField
            
            required
            autoComplete="new-password"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            placeholder="••••••••"
            dir="ltr"
          />
        </div>

        {legacy && (
          <p className="rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-800" role="note">
            حساب‌های آزمایشی قدیمی این مرورگر منتقل نمی‌شوند (رمزها منتقل نمی‌شوند)؛ حساب جدید با ایمیل بساز. سبد خریدت حفظ می‌شود.
          </p>
        )}

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2" role="alert">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn btn-cta w-full py-3.5 text-sm disabled:opacity-60"
        >
          {loading ? "..." : "ثبت‌نام و ورود"}
        </button>
      </form>
      )}

      <p className="mt-8 text-center text-sm text-[var(--secondary)]">
        قبلاً ثبت‌نام کردی؟{" "}
        <Link href="/auth/login/" className="text-link font-medium">
          ورود
        </Link>
      </p>
    </div>
  );
}
