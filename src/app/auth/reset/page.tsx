"use client";

import { useState } from "react";
import Link from "next/link";
import { useCustomerSession } from "@/lib/customer-auth";
import { setNewPassword } from "@/lib/account-security";

export default function ResetPage() {
  const { user, ready } = useCustomerSession();
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await setNewPassword(pw);
    setMsg(r.ok ? { ok: true, text: "رمز عبور در حساب تغییر کرد." } : { ok: false, text: r.error });
  };
  return (
    <div className="mx-auto max-w-md px-4 py-16" dir="rtl">
      <h1 className="text-2xl font-bold">رمز عبور جدید</h1>
      {ready && !user && <p role="alert" className="mt-4 text-sm">لینک بازیابی معتبر نیست یا منقضی شده است. <Link href="/auth/forgot/" className="underline">دوباره درخواست بده</Link>.</p>}
      {user && (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input type="password" required minLength={8} dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="حداقل ۸ کاراکتر" className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-sm" />
          <button type="submit" className="btn btn-primary w-full py-3 text-sm">ذخیرهٔ رمز جدید</button>
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-4 text-sm">{msg.text}</p>}
    </div>
  );
}
