"use client";

import { useEffect, useState } from "react";
import { addMedia, loadMedia, removeMedia } from "@/lib/cms/storage";
import { newId, type CmsMedia } from "@/lib/cms/types";
import { compressImageToBudget } from "@/lib/image";

export default function CmsMediaAdmin() {
  const [list, setList] = useState<CmsMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const refresh = () => setList(loadMedia());
  useEffect(() => {
    refresh();
  }, []);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setErr("");
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue;
        const { src, size } = await compressImageToBudget(file);
        addMedia({
          id: newId("media"),
          name: file.name,
          mime: "image/jpeg",
          src,
          size,
          createdAt: Date.now(),
        });
      }
      refresh();
    } catch {
      setErr("آپلود ناموفق — فایل را کوچک‌تر امتحان کن.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (src: string) => {
    try {
      await navigator.clipboard.writeText(src);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="max-w-4xl" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">کتابخانه رسانه</h1>
        <p className="text-sm text-[var(--secondary)]">
          تصاویر فشرده در مرورگر ذخیره می‌شوند
        </p>
      </div>

      <label className="mb-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] px-6 py-10 text-sm hover:border-[var(--accent)]">
        <span className="font-medium">{busy ? "در حال فشرده‌سازی…" : "انتخاب یا رها کردن تصویر"}</span>
        <span className="mt-1 text-xs text-[var(--secondary)]">JPG / PNG — چندتایی مجاز</span>
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          disabled={busy}
          onChange={(e) => onFiles(e.target.files)}
        />
      </label>
      {err && <p className="mb-4 text-sm text-red-600">{err}</p>}

      {list.length === 0 ? (
        <p className="text-sm text-[var(--secondary)]">رسانه‌ای نیست.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {list.map((m) => (
            <div
              key={m.id}
              className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.src} alt={m.name} className="aspect-square w-full object-cover" />
              <div className="space-y-1 p-2 text-[10px]">
                <p className="truncate font-medium">{m.name}</p>
                <p className="text-[var(--secondary)]">{Math.round(m.size / 1024)} KB</p>
                <div className="flex gap-2">
                  <button type="button" className="text-link" onClick={() => copy(m.src)}>
                    کپی URL
                  </button>
                  <button
                    type="button"
                    className="text-red-600"
                    onClick={() => {
                      removeMedia(m.id);
                      refresh();
                    }}
                  >
                    حذف
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
