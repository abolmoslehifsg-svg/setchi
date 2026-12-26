"use client";

import { useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/account-security";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const r = await requestPasswordReset(email);
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: "اگر این ایمیل در سایت ثبت شده باشد، لینک بازیابی برایش ارسال می‌شود. پوشهٔ اسپم را هم ببین." } : { ok: false, text: r.error });
  };
  return (
    <div className="mx-auto max-w-md px-4 py-16" dir="rtl">
      <h1 className="text-2xl font-bold">فراموشی رمز عبور</h1>
      {!isSupabaseConfigured() ? <p role="status" className="mt-4 text-sm">بازیابی رمز فقط با حساب کاربری واقعی در دسترس است.</p> : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input type="email" required dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm" />
          <button type="submit" disabled={busy} className="btn btn-primary w-full py-3 text-sm">{busy ? "در حال ارسال…" : "ارسال لینک بازیابی"}</button>
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-4 text-sm">{msg.text}</p>}
      <p className="mt-6 text-sm"><Link href="/auth/login/" className="underline">بازگشت به ورود</Link></p>
    </div>
  );
}
