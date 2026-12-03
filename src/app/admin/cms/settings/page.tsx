"use client";

import { useEffect, useState } from "react";
import { loadSettings, saveSettings } from "@/lib/cms/storage";
import type { CmsSettings } from "@/lib/cms/types";

const fieldClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm";

export default function CmsSettingsPage() {
  const [s, setS] = useState<CmsSettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setS(loadSettings());
  }, []);

  if (!s) return <p className="text-sm text-[var(--secondary)]">…</p>;

  const save = () => {
    saveSettings(s);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-xl" dir="rtl">
      <h1 className="mb-1 text-2xl font-bold">تنظیمات عمومی</h1>
      <p className="mb-6 text-sm text-[var(--secondary)]">Settings → General</p>

      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs text-[var(--secondary)]">عنوان سایت</label>
          <input
            className={fieldClass}
            value={s.siteTitle}
            onChange={(e) => setS({ ...s, siteTitle: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-[var(--secondary)]">معرفی کوتاه</label>
          <input
            className={fieldClass}
            value={s.tagline}
            onChange={(e) => setS({ ...s, tagline: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-[var(--secondary)]">زبان</label>
          <select
            className={fieldClass}
            value={s.siteLanguage}
            onChange={(e) => setS({ ...s, siteLanguage: e.target.value as "fa" | "en" })}
          >
            <option value="fa">فارسی</option>
            <option value="en">English</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-[var(--secondary)]">نوشته در هر صفحه</label>
          <input
            type="number"
            min={1}
            max={50}
            className={fieldClass}
            value={s.postsPerPage}
            onChange={(e) => setS({ ...s, postsPerPage: Number(e.target.value) || 10 })}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={s.allowComments}
            onChange={(e) => setS({ ...s, allowComments: e.target.checked })}
          />
          اجازه دیدگاه
        </label>
      </div>

      <button type="button" onClick={save} className="btn btn-cta mt-6 px-6 py-2.5 text-sm">
        ذخیره تغییرات
      </button>
      {saved && <span className="mr-3 text-sm text-green-700">ذخیره شد</span>}
    </div>
  );
}
