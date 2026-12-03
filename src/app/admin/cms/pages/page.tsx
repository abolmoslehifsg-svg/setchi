"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BlockEditor } from "@/components/cms/BlockEditor";
import {
  loadPages,
  publicPageHref,
  removePage,
  upsertPage,
} from "@/lib/cms/storage";
import { emptyPage, slugify, type CmsPage } from "@/lib/cms/types";

export default function CmsPagesAdmin() {
  const [list, setList] = useState<CmsPage[]>([]);
  const [editing, setEditing] = useState<CmsPage | null>(null);
  const [msg, setMsg] = useState("");

  const refresh = () => setList(loadPages());

  useEffect(() => {
    refresh();
  }, []);

  const startNew = () => setEditing(emptyPage());
  const startEdit = (p: CmsPage) => setEditing({ ...p, blocks: [...p.blocks] });

  const save = () => {
    if (!editing) return;
    const slug = slugify(editing.slug || editing.title);
    upsertPage({ ...editing, slug, updatedAt: Date.now() });
    setMsg("ذخیره شد");
    setEditing(null);
    refresh();
    setTimeout(() => setMsg(""), 2000);
  };

  const del = (id: string) => {
    if (!confirm("حذف این برگه؟")) return;
    removePage(id);
    if (editing?.id === id) setEditing(null);
    refresh();
  };

  const sorted = useMemo(
    () => [...list].sort((a, b) => b.updatedAt - a.updatedAt),
    [list]
  );

  if (editing) {
    return (
      <div className="max-w-3xl" dir="rtl">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditing(null)} className="text-sm text-link">
            ← برگشت به لیست
          </button>
          <button type="button" onClick={save} className="btn btn-cta px-4 py-2 text-sm">
            ذخیره
          </button>
          <select
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm"
            value={editing.status}
            onChange={(e) =>
              setEditing({ ...editing, status: e.target.value as CmsPage["status"] })
            }
          >
            <option value="draft">پیش‌نویس</option>
            <option value="publish">منتشر</option>
          </select>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">عنوان</label>
            <input
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">نامک (slug)</label>
            <input
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-mono"
              value={editing.slug}
              onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
            />
          </div>
        </div>

        <BlockEditor
          blocks={editing.blocks}
          onChange={(blocks) => setEditing({ ...editing, blocks })}
        />
      </div>
    );
  }

  return (
    <div className="max-w-3xl" dir="rtl">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">برگه‌ها</h1>
          <p className="text-sm text-[var(--secondary)]">Pages — شبیه برگه‌های وردپرس</p>
        </div>
        <button type="button" onClick={startNew} className="btn btn-cta px-4 py-2 text-sm">
          + برگه جدید
        </button>
      </div>
      {msg && <p className="mb-3 text-sm text-green-700">{msg}</p>}

      {sorted.length === 0 ? (
        <p className="text-sm text-[var(--secondary)]">هنوز برگه‌ای نیست.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3"
            >
              <div>
                <p className="font-medium">{p.title}</p>
                <p className="text-xs text-[var(--secondary)]" dir="ltr">
                  /{p.slug} · {p.status === "publish" ? "منتشر" : "پیش‌نویس"}
                </p>
              </div>
              <div className="flex gap-2 text-sm">
                {p.status === "publish" && (
                  <Link href={publicPageHref(p.slug)} className="text-link" target="_blank">
                    مشاهده
                  </Link>
                )}
                <button type="button" className="text-link" onClick={() => startEdit(p)}>
                  ویرایش
                </button>
                <button type="button" className="text-red-600" onClick={() => del(p.id)}>
                  حذف
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
