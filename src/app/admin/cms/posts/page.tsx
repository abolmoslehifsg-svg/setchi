"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BlockEditor } from "@/components/cms/BlockEditor";
import {
  loadPosts,
  publicPageHref,
  removePost,
  upsertPost,
} from "@/lib/cms/storage";
import { emptyPost, slugify, type CmsPost } from "@/lib/cms/types";

export default function CmsPostsAdmin() {
  const [list, setList] = useState<CmsPost[]>([]);
  const [editing, setEditing] = useState<CmsPost | null>(null);

  const refresh = () => setList(loadPosts());
  useEffect(() => {
    refresh();
  }, []);

  const save = () => {
    if (!editing) return;
    upsertPost({
      ...editing,
      slug: slugify(editing.slug || editing.title),
      updatedAt: Date.now(),
    });
    setEditing(null);
    refresh();
  };

  const sorted = useMemo(
    () => [...list].sort((a, b) => b.updatedAt - a.updatedAt),
    [list]
  );

  if (editing) {
    return (
      <div className="max-w-3xl" dir="rtl">
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing(null)} className="text-sm text-link">
            ← لیست
          </button>
          <button type="button" onClick={save} className="btn btn-cta px-4 py-2 text-sm">
            ذخیره
          </button>
          <select
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm"
            value={editing.status}
            onChange={(e) =>
              setEditing({ ...editing, status: e.target.value as CmsPost["status"] })
            }
          >
            <option value="draft">پیش‌نویس</option>
            <option value="publish">منتشر</option>
          </select>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <input
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
            placeholder="عنوان"
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
          />
          <input
            dir="ltr"
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-mono"
            placeholder="slug"
            value={editing.slug}
            onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
          />
          <input
            className="sm:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
            placeholder="برچسب‌ها با ویرگول"
            value={editing.tags.join("، ")}
            onChange={(e) =>
              setEditing({
                ...editing,
                tags: e.target.value
                  .split(/[,،]/)
                  .map((t) => t.trim())
                  .filter(Boolean),
              })
            }
          />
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
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">نوشته‌ها</h1>
          <p className="text-sm text-[var(--secondary)]">Posts / بلاگ</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(emptyPost())}
          className="btn btn-cta px-4 py-2 text-sm"
        >
          + نوشته جدید
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-[var(--secondary)]">نوشته‌ای نیست.</p>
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
                  {p.slug} · {p.status}
                </p>
              </div>
              <div className="flex gap-2 text-sm">
                {p.status === "publish" && (
                  <Link href={publicPageHref(p.slug)} className="text-link" target="_blank">
                    مشاهده
                  </Link>
                )}
                <button type="button" className="text-link" onClick={() => setEditing({ ...p })}>
                  ویرایش
                </button>
                <button
                  type="button"
                  className="text-red-600"
                  onClick={() => {
                    if (confirm("حذف؟")) {
                      removePost(p.id);
                      refresh();
                    }
                  }}
                >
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
