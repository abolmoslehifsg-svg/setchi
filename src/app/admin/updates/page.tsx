"use client";

import { useEffect, useState } from "react";
import {
  APP_BUILD_LABEL,
  APP_VERSION,
  createSnapshot,
  describeRestore,
  deleteSnapshot,
  exportSnapshotJson,
  fetchGitHubReleases,
  importSnapshotJson,
  loadSnapshots,
  restoreSnapshot,
  type RestoreMode,
  type DataSnapshot,
  type GhRelease,
} from "@/lib/updates";

export default function AdminUpdatesPage() {
  const [snaps, setSnaps] = useState<DataSnapshot[]>([]);
  const [releases, setReleases] = useState<GhRelease[]>([]);
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState("");
  const [loadingRel, setLoadingRel] = useState(false);
  const [mode, setMode] = useState<RestoreMode>("replace");
  const [msgOk, setMsgOk] = useState(true);

  const refresh = () => setSnaps(loadSnapshots());

  useEffect(() => {
    refresh();
    setLoadingRel(true);
    fetchGitHubReleases().then((r) => {
      setReleases(r);
      setLoadingRel(false);
    });
  }, []);

  const flash = (t: string, ok = true) => {
    setMsg(t);
    setMsgOk(ok);
    setTimeout(() => setMsg(""), ok ? 4000 : 10000); // errors stay long enough to be read
  };

  const onImportFile = async (file: File) => {
    let text: string;
    try { text = await file.text(); } catch { flash("خواندن فایل ناموفق بود.", false); return; }
    if (mode === "replace" && !confirm("بازیابی کامل: داده‌ی ادمینی که در این فایل نیست حذف می‌شود. ادامه؟")) return;
    const r = importSnapshotJson(text, mode);
    refresh();
    flash(describeRestore(r), r.ok);
  };

  return (
    <div className="space-y-8 max-w-3xl" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold">به‌روزرسانی و نسخه‌ها</h1>
        <p className="mt-1 text-sm text-[var(--secondary)]">
          نسخه کد، پشتیبان داده ادمین، انتشارهای گیت‌هاب
        </p>
      </div>
      {msg && (
        <p role={msgOk ? "status" : "alert"} className={msgOk ? "rounded-lg bg-[var(--success-soft)] px-3 py-2 text-sm text-[var(--success)]" : "rounded-lg border border-[var(--danger)] px-3 py-2 text-sm text-[var(--danger)]"}>{msg}</p>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-2">
        <h2 className="font-bold">نسخه فعلی کد</h2>
        <p className="text-sm">
          <span className="font-mono text-lg" dir="ltr">v{APP_VERSION}</span>
          <span className="text-[var(--secondary)] mr-2">· {APP_BUILD_LABEL}</span>
        </p>
        <p className="text-xs text-[var(--secondary)] leading-relaxed">
          سایت روی GitHub Pages استاتیک است؛ نصب نسخه کد از داخل پنل ممکن نیست و با پوش/Release انجام می‌شود.
          برای برگرداندن داده ادمین (محصول، استایل، محتوا) از پشتیبان زیر استفاده کن.
        </p>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
        <h2 className="font-bold">پشتیبان / برگرداندن داده</h2>
        <label className="text-sm block">
          روش بازیابی / ایمپورت
          <select value={mode} onChange={(e) => setMode(e.target.value as RestoreMode)} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm">
            <option value="replace">بازیابی کامل (آنچه در پشتیبان نیست حذف می‌شود)</option>
            <option value="merge">ادغام (فقط بخش‌های موجود در پشتیبان نوشته می‌شوند)</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-sm flex-1 min-w-[12rem]">
            برچسب
            <input
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثلاً قبل از تخفیف"
            />
          </label>
          <button
            type="button"
            className="rounded-full bg-[var(--foreground)] px-4 py-2 text-sm text-[var(--background)]"
            onClick={() => {
              const r = createSnapshot(label.trim() || `پشتیبان ${new Date().toLocaleString("fa-IR")}`);
              refresh();
              if (r.ok) { setLabel(""); flash("پشتیبان ذخیره شد"); } else flash(r.error, false);
            }}
          >
            ذخیره نسخه فعلی
          </button>
          <button
            type="button"
            className="rounded-full border border-[var(--border)] px-4 py-2 text-sm"
            onClick={() => {
              const blob = new Blob([exportSnapshotJson()], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `setchi-backup-${APP_VERSION}.json`;
              a.click();
            }}
          >
            دانلود JSON
          </button>
          <label className="rounded-full border border-[var(--border)] px-4 py-2 text-sm cursor-pointer">
            ایمپورت JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <ul className="divide-y divide-[var(--border)]">
          {snaps.length === 0 && (
            <li className="py-3 text-sm text-[var(--secondary)]">هنوز پشتیبانی نیست.</li>
          )}
          {snaps.map((s) => (
            <li key={s.id} className="py-3 flex flex-wrap items-center gap-2 justify-between">
              <div>
                <p className="font-medium text-sm">{s.label}</p>
                <p className="text-xs text-[var(--secondary)]" dir="ltr">
                  {new Date(s.createdAt).toLocaleString()} · code v{s.version}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="rounded-full border border-[var(--border)] px-3 py-1 text-xs"
                  onClick={() => {
                    if (confirm(mode === "replace" ? "بازیابی کامل: داده‌ی فعلی با این پشتیبان جایگزین و بخش‌های غایب حذف شوند؟" : "بخش‌های این پشتیبان روی داده‌ی فعلی ادغام شوند؟")) {
                      const r = restoreSnapshot(s.id, mode);
                      refresh();
                      flash(describeRestore(r), r.ok);
                    }
                  }}
                >
                  نصب دوباره
                </button>
                <button
                  type="button"
                  className="rounded-full border border-[var(--border)] px-3 py-1 text-xs"
                  onClick={() => {
                    const blob = new Blob([exportSnapshotJson(s.id)], { type: "application/json" });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(blob);
                    a.download = `${s.id}.json`;
                    a.click();
                  }}
                >
                  دانلود
                </button>
                <button
                  type="button"
                  className="rounded-full border border-[var(--danger)] text-[var(--danger)] px-3 py-1 text-xs"
                  onClick={() => {
                    deleteSnapshot(s.id);
                    refresh();
                  }}
                >
                  حذف
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3">
        <h2 className="font-bold">انتشارهای گیت‌هاب</h2>
        {loadingRel && <p className="text-sm text-[var(--secondary)]">در حال دریافت…</p>}
        {!loadingRel && releases.length === 0 && (
          <p className="text-sm text-[var(--secondary)]">
            هنوز Release ثبت نشده. برای برگشت کد باید روی main کامیت قبلی را بیاوری یا از Actions تگ را دیپلوی کنی.
          </p>
        )}
        <ul className="space-y-3">
          {releases.map((r) => (
            <li key={r.tag_name} className="border border-[var(--border)] rounded-xl p-3">
              <div className="flex justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-medium">{r.name || r.tag_name}</p>
                  <p className="text-xs text-[var(--secondary)]" dir="ltr">
                    {r.tag_name} · {r.published_at?.slice(0, 10)}
                  </p>
                </div>
                <a href={r.html_url} target="_blank" rel="noreferrer" className="text-sm text-[var(--link)] underline">
                  گیت‌هاب
                </a>
              </div>
            </li>
          ))}
        </ul>
        <a
          href="https://github.com/abolmoslehifsg-svg/setchi/releases"
          target="_blank"
          rel="noreferrer"
          className="inline-block text-sm text-[var(--link)] underline"
        >
          همه Releases
        </a>
      </section>
    </div>
  );
}
