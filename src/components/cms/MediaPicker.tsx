"use client";

import { useEffect, useState } from "react";
import { addMedia, loadMedia } from "@/lib/cms/storage";
import { newId, type CmsMedia } from "@/lib/cms/types";

type Props = {
  open: boolean;
  onClose: () => void;
  onSelect: (src: string, media?: CmsMedia) => void;
};

const MAX_BYTES = 400_000;

async function compressImage(file: File): Promise<{ src: string; size: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1200;
        let { width, height } = img;
        if (width > max || height > max) {
          const r = Math.min(max / width, max / height);
          width = Math.round(width * r);
          height = Math.round(height * r);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("canvas"));
        ctx.drawImage(img, 0, 0, width, height);
        let q = 0.72;
        let src = canvas.toDataURL("image/jpeg", q);
        while (src.length > MAX_BYTES * 1.37 && q > 0.4) {
          q -= 0.08;
          src = canvas.toDataURL("image/jpeg", q);
        }
        resolve({ src, size: Math.round((src.length * 3) / 4) });
      };
      img.onerror = () => reject(new Error("img"));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** مدال انتخاب از کتابخانه رسانه — شبیه Insert Media وردپرس */
export function MediaPicker({ open, onClose, onSelect }: Props) {
  const [list, setList] = useState<CmsMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"library" | "upload">("library");
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (open) setList(loadMedia());
  }, [open]);

  if (!open) return null;

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue;
        const { src, size } = await compressImage(file);
        const item: CmsMedia = {
          id: newId("media"),
          name: file.name,
          mime: "image/jpeg",
          src,
          size,
          createdAt: Date.now(),
        };
        addMedia(item);
      }
      setList(loadMedia());
      setTab("library");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[var(--card)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="font-semibold">افزودن رسانه</h2>
          <button type="button" onClick={onClose} className="text-sm text-[var(--secondary)]">
            بستن
          </button>
        </div>

        <div className="flex gap-4 border-b border-[var(--border)] px-4 text-sm">
          <button
            type="button"
            className={`py-2 ${
              tab === "library"
                ? "border-b-2 border-[var(--foreground)] font-medium"
                : "text-[var(--secondary)]"
            }`}
            onClick={() => setTab("library")}
          >
            کتابخانه
          </button>
          <button
            type="button"
            className={`py-2 ${
              tab === "upload"
                ? "border-b-2 border-[var(--foreground)] font-medium"
                : "text-[var(--secondary)]"
            }`}
            onClick={() => setTab("upload")}
          >
            آپلود / URL
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === "library" &&
            (list.length === 0 ? (
              <p className="text-sm text-[var(--secondary)]">رسانه‌ای نیست — از تب آپلود اضافه کن.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {list.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="overflow-hidden rounded-lg border border-[var(--border)] hover:ring-2 hover:ring-[var(--accent)]"
                    onClick={() => {
                      onSelect(m.src, m);
                      onClose();
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.src} alt={m.name} className="aspect-square w-full object-cover" />
                  </button>
                ))}
              </div>
            ))}

          {tab === "upload" && (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-[var(--border)] py-8 text-sm">
                {busy ? "فشرده‌سازی…" : "انتخاب فایل تصویر"}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => onFiles(e.target.files)}
                />
              </label>
              <div>
                <label className="mb-1 block text-xs text-[var(--secondary)]">یا آدرس خارجی</label>
                <div className="flex gap-2">
                  <input
                    dir="ltr"
                    className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                  />
                  <button
                    type="button"
                    className="btn btn-cta px-4 py-2 text-sm"
                    onClick={() => {
                      if (!url.trim()) return;
                      onSelect(url.trim());
                      onClose();
                    }}
                  >
                    استفاده
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
