"use client";

import { useState } from "react";
import type { CmsBlock } from "@/lib/cms/types";
import { newId } from "@/lib/cms/types";
import { MediaPicker } from "@/components/cms/MediaPicker";
import { BlockRenderer } from "@/components/cms/BlockRenderer";

type Props = {
  blocks: CmsBlock[];
  onChange: (blocks: CmsBlock[]) => void;
};

export function BlockEditor({ blocks, onChange }: Props) {
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");

  const update = (id: string, patch: Partial<CmsBlock>) => {
    onChange(blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as CmsBlock) : b)));
  };

  const remove = (id: string) => onChange(blocks.filter((b) => b.id !== id));

  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[j]] = [next[j], next[index]];
    onChange(next);
  };

  const add = (type: CmsBlock["type"]) => {
    let block: CmsBlock;
    switch (type) {
      case "heading":
        block = { id: newId("b"), type: "heading", level: 2, text: "عنوان" };
        break;
      case "paragraph":
        block = { id: newId("b"), type: "paragraph", text: "" };
        break;
      case "image":
        block = { id: newId("b"), type: "image", src: "", alt: "" };
        break;
      case "button":
        block = { id: newId("b"), type: "button", label: "دکمه", href: "/" };
        break;
      case "quote":
        block = { id: newId("b"), type: "quote", text: "" };
        break;
      case "divider":
        block = { id: newId("b"), type: "divider" };
        break;
      case "list":
        block = { id: newId("b"), type: "list", ordered: false, items: [""] };
        break;
      case "html":
        block = { id: newId("b"), type: "html", html: "<p></p>" };
        break;
      case "gallery":
        block = {
          id: newId("b"),
          type: "gallery",
          images: [{ src: "", alt: "" }],
          columns: 3,
        };
        break;
      case "video":
        block = { id: newId("b"), type: "video", src: "", poster: "", caption: "" };
        break;
      default:
        return;
    }
    onChange([...blocks, block]);
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-2">
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 text-xs ${
            mode === "edit"
              ? "bg-[var(--foreground)] text-[var(--background)]"
              : "border border-[var(--border)]"
          }`}
          onClick={() => setMode("edit")}
        >
          ویرایش
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 text-xs ${
            mode === "preview"
              ? "bg-[var(--foreground)] text-[var(--background)]"
              : "border border-[var(--border)]"
          }`}
          onClick={() => setMode("preview")}
        >
          پیش‌نمایش زنده
        </button>
        <span className="text-[10px] text-[var(--secondary)]">{blocks.length} بلوک</span>
      </div>

      {mode === "preview" ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
          {blocks.length === 0 ? (
            <p className="text-sm text-[var(--secondary)]">محتوایی برای پیش‌نمایش نیست.</p>
          ) : (
            <BlockRenderer blocks={blocks} />
          )}
        </div>
      ) : (
        <>
          {blocks.map((b, i) => (
            <div key={b.id} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[var(--secondary)]">
                <span className="rounded-full bg-[var(--muted)] px-2 py-0.5 font-mono">{b.type}</span>
                <button type="button" className="hover:underline" onClick={() => move(i, -1)}>
                  بالا
                </button>
                <button type="button" className="hover:underline" onClick={() => move(i, 1)}>
                  پایین
                </button>
                <button
                  type="button"
                  className="text-red-600 hover:underline"
                  onClick={() => remove(b.id)}
                >
                  حذف
                </button>
              </div>

              {b.type === "heading" && (
                <div className="flex gap-2">
                  <select
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-sm"
                    value={b.level}
                    onChange={(e) => update(b.id, { level: Number(e.target.value) as 1 | 2 | 3 })}
                  >
                    <option value={1}>H1</option>
                    <option value={2}>H2</option>
                    <option value={3}>H3</option>
                  </select>
                  <input
                    className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.text}
                    onChange={(e) => update(b.id, { text: e.target.value })}
                  />
                </div>
              )}

              {b.type === "paragraph" && (
                <textarea
                  rows={3}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                  value={b.text}
                  onChange={(e) => update(b.id, { text: e.target.value })}
                />
              )}

              {b.type === "image" && (
                <div className="space-y-2">
                  <button
                    type="button"
                    className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--muted)]"
                    onClick={() => setPickerFor(b.id)}
                  >
                    انتخاب از رسانه
                  </button>
                  <input
                    placeholder="آدرس تصویر"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    dir="ltr"
                    value={b.src}
                    onChange={(e) => update(b.id, { src: e.target.value })}
                  />
                  <input
                    placeholder="alt"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.alt}
                    onChange={(e) => update(b.id, { alt: e.target.value })}
                  />
                  {b.src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.src} alt={b.alt} className="max-h-40 rounded-lg object-cover" />
                  )}
                </div>
              )}

              {b.type === "button" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    placeholder="برچسب"
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.label}
                    onChange={(e) => update(b.id, { label: e.target.value })}
                  />
                  <input
                    placeholder="لینک"
                    dir="ltr"
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.href}
                    onChange={(e) => update(b.id, { href: e.target.value })}
                  />
                </div>
              )}

              {b.type === "quote" && (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.text}
                    onChange={(e) => update(b.id, { text: e.target.value })}
                  />
                  <input
                    placeholder="منبع"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.cite || ""}
                    onChange={(e) => update(b.id, { cite: e.target.value })}
                  />
                </div>
              )}

              {b.type === "list" && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={!!b.ordered}
                      onChange={(e) => update(b.id, { ordered: e.target.checked })}
                    />
                    شماره‌دار
                  </label>
                  {(b.items || []).map((item, idx) => (
                    <input
                      key={idx}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                      value={item}
                      onChange={(e) => {
                        const items = [...(b.items || [])];
                        items[idx] = e.target.value;
                        update(b.id, { items });
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    className="text-xs text-link"
                    onClick={() => update(b.id, { items: [...(b.items || []), ""] })}
                  >
                    + آیتم
                  </button>
                </div>
              )}

              {b.type === "html" && (
                <textarea
                  rows={4}
                  dir="ltr"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs"
                  value={b.html}
                  onChange={(e) => update(b.id, { html: e.target.value })}
                />
              )}

              {b.type === "gallery" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span>ستون‌ها:</span>
                    <select
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                      value={b.columns || 3}
                      onChange={(e) =>
                        update(b.id, { columns: Number(e.target.value) as 2 | 3 | 4 })
                      }
                    >
                      <option value={2}>۲</option>
                      <option value={3}>۳</option>
                      <option value={4}>۴</option>
                    </select>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() =>
                        update(b.id, {
                          images: [...(b.images || []), { src: "", alt: "" }],
                        })
                      }
                    >
                      + تصویر
                    </button>
                  </div>
                  {(b.images || []).map((im, idx) => (
                    <div key={idx} className="flex flex-wrap gap-2">
                      <input
                        dir="ltr"
                        placeholder="URL تصویر"
                        className="min-w-[12rem] flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                        value={im.src}
                        onChange={(e) => {
                          const images = [...(b.images || [])];
                          images[idx] = { ...images[idx], src: e.target.value };
                          update(b.id, { images });
                        }}
                      />
                      <input
                        placeholder="alt"
                        className="w-28 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                        value={im.alt || ""}
                        onChange={(e) => {
                          const images = [...(b.images || [])];
                          images[idx] = { ...images[idx], alt: e.target.value };
                          update(b.id, { images });
                        }}
                      />
                      <button
                        type="button"
                        className="text-xs text-red-600"
                        onClick={() => {
                          const images = (b.images || []).filter((_, i) => i !== idx);
                          update(b.id, { images });
                        }}
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {b.type === "video" && (
                <div className="space-y-2">
                  <input
                    dir="ltr"
                    placeholder="URL ویدیو (mp4 / webm)"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.src}
                    onChange={(e) => update(b.id, { src: e.target.value })}
                  />
                  <input
                    dir="ltr"
                    placeholder="پوستر (اختیاری)"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.poster || ""}
                    onChange={(e) => update(b.id, { poster: e.target.value })}
                  />
                  <input
                    placeholder="توضیح"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                    value={b.caption || ""}
                    onChange={(e) => update(b.id, { caption: e.target.value })}
                  />
                  {b.src && (
                    <video
                      src={b.src}
                      poster={b.poster || undefined}
                      controls
                      className="max-h-40 w-full rounded-lg bg-black"
                    />
                  )}
                </div>
              )}

              {b.type === "divider" && (
                <p className="text-center text-xs text-[var(--secondary)]">— جداکننده —</p>
              )}
            </div>
          ))}

          <div className="flex flex-wrap gap-2">
            {(
              [
                ["paragraph", "پاراگراف"],
                ["heading", "عنوان"],
                ["image", "تصویر"],
                ["list", "فهرست"],
                ["button", "دکمه"],
                ["quote", "نقل‌قول"],
                ["divider", "خط"],
                ["html", "HTML"],
                ["gallery", "گالری"],
                ["video", "ویدیو"],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => add(t)}
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--muted)]"
              >
                + {label}
              </button>
            ))}
          </div>
        </>
      )}

      <MediaPicker
        open={!!pickerFor}
        onClose={() => setPickerFor(null)}
        onSelect={(src) => {
          if (pickerFor) update(pickerFor, { src });
        }}
      />
    </div>
  );
}
