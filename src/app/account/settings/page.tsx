"use client";

import { useState } from "react";
import Link from "next/link";
import { useCustomerSession } from "@/lib/customer-auth";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { changeEmail, setNewPassword } from "@/lib/account-security";

export default function SettingsPage() {
  const { user, ready } = useCustomerSession();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const signedIn = user?.source === "supabase";
  const doEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await changeEmail(email);
    setMsg(r.ok ? { ok: true, text: "لینک تأیید به ایمیل(های) حساب ارسال شد؛ تا تأیید، ایمیل قبلی فعال می‌ماند." } : { ok: false, text: r.error });
  };
  const doPw = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await setNewPassword(pw);
    setMsg(r.ok ? { ok: true, text: "رمز عبور تغییر کرد." } : { ok: false, text: r.error });
    if (r.ok) setPw("");
  };
  const input = "w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm";
  return (
    <div className="mx-auto max-w-md px-4 py-10" dir="rtl">
      <h1 className="text-2xl font-bold">تنظیمات حساب</h1>
      {!isSupabaseConfigured() && <p role="status" className="mt-4 text-sm">تنظیمات حساب فقط با حساب کاربری واقعی در دسترس است.</p>}
      {isSupabaseConfigured() && ready && !signedIn && <p role="status" className="mt-4 text-sm"><Link href="/auth/login/" className="underline">وارد شو</Link> تا تنظیمات را ببینی.</p>}
      {signedIn && (
        <div className="mt-6 space-y-8">
          <form onSubmit={doEmail} className="space-y-3">
            <h2 className="font-semibold">تغییر ایمیل</h2>
            <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="new@example.com" className={input} />
            <button type="submit" className="btn btn-ghost px-5 py-2 text-sm">ارسال لینک تأیید</button>
          </form>
          <form onSubmit={doPw} className="space-y-3">
            <h2 className="font-semibold">تغییر رمز عبور</h2>
            <input type="password" required minLength={8} dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="حداقل ۸ کاراکتر" className={input} />
            <button type="submit" className="btn btn-ghost px-5 py-2 text-sm">ذخیره</button>
          </form>
          <p className="text-sm"><Link href="/account/addresses/" className="underline">آدرس‌ها</Link> · <Link href="/account/orders/" className="underline">سفارش‌ها</Link></p>
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-4 text-sm">{msg.text}</p>}
    </div>
  );
}
