"use client";

import { useState } from "react";
import { exportBundle, importBundle } from "@/lib/cms/storage";
import type { CmsExportBundle } from "@/lib/cms/types";

export default function CmsToolsPage() {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const doExport = () => {
    const bundle = exportBundle();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `setchi-cms-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg("فایل خروجی دانلود شد");
  };

  const onImport = async (file: File | null, mode: "replace" | "merge") => {
    if (!file) return;
    setErr("");
    setMsg("");
    try {
      const text = await file.text();
      const data = JSON.parse(text) as CmsExportBundle;
      if (!confirm(mode === "replace" ? "جایگزینی کامل داده‌های CMS؟" : "ادغام با داده‌های فعلی؟"))
        return;
      importBundle(data, mode);
      setMsg(mode === "replace" ? "جایگزین شد" : "ادغام شد");
    } catch {
      setErr("فایل نامعتبر است");
    }
  };

  return (
    <div className="max-w-xl" dir="rtl">
      <h1 className="text-2xl font-bold mb-1">ابزارها</h1>
      <p className="text-sm text-[var(--secondary)] mb-6">
        Export / Import — پشتیبان ضروری برای CMS محلی
      </p>

      <section className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-semibold mb-2">خروجی (Export)</h2>
        <p className="text-sm text-[var(--secondary)] mb-4">
          برگه، نوشته، رسانه، منو، دسته و تنظیمات در یک JSON
        </p>
        <button type="button" onClick={doExport} className="btn btn-cta px-5 py-2 text-sm">
          دانلود پشتیبان
        </button>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="font-semibold mb-2">ورودی (Import)</h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="btn btn-outline cursor-pointer px-4 py-2 text-sm text-center">
            جایگزینی کامل
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => onImport(e.target.files?.[0] || null, "replace")}
            />
          </label>
          <label className="rounded-full border border-[var(--border)] px-4 py-2 text-sm text-center cursor-pointer hover:bg-[var(--muted)]">
            ادغام
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => onImport(e.target.files?.[0] || null, "merge")}
            />
          </label>
        </div>
      </section>

      {msg && <p className="mt-4 text-sm text-green-700">{msg}</p>}
      {err && <p className="mt-4 text-sm text-red-600">{err}</p>}
    </div>
  );
}
