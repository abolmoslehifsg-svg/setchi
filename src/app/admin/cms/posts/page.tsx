"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BlockEditor } from "@/components/cms/BlockEditor";
import { MediaPicker } from "@/components/cms/MediaPicker";
import {
  addPageToMenu,
  bulkRestorePosts,
  countByStatus,
  loadPosts,
  loadTerms,
  publicPageHref,
  removePost,
  restorePost,
  trashPost,
  upsertPost,
} from "@/lib/cms/storage";
import { RevisionsPanel } from "@/components/cms/RevisionsPanel";
import { applyTemplate, PAGE_TEMPLATES } from "@/lib/cms/templates";
import { emptyPost, slugify, type CmsPost, type CmsStatus, type CmsTerm } from "@/lib/cms/types";

type Filter = "all" | CmsStatus;

export default function CmsPostsAdmin() {
  const [list, setList] = useState<CmsPost[]>([]);
  const [terms, setTerms] = useState<CmsTerm[]>([]);
  const [editing, setEditing] = useState<CmsPost | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<"title" | "status" | "date">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [msg, setMsg] = useState("");
  const [featPicker, setFeatPicker] = useState(false);

  const refresh = () => {
    setList(loadPosts());
    setTerms(loadTerms());
  };
  useEffect(() => {
    refresh();
  }, []);

  const counts = useMemo(() => countByStatus(list), [list]);
  const visible = useMemo(() => {
    const base =
      filter === "all"
        ? list.filter((p) => p.status !== "trash")
        : list.filter((p) => p.status === filter);
    const s = q.trim().toLowerCase();
    const rows = s
      ? base.filter(
          (p) =>
            p.title.toLowerCase().includes(s) ||
            p.slug.toLowerCase().includes(s) ||
            (p.excerpt || "").toLowerCase().includes(s) ||
            (p.tags || []).some((tag) => tag.toLowerCase().includes(s))
        )
      : [...base];
    const dir = sortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (sortKey === "title") return a.title.localeCompare(b.title, "fa") * dir;
      if (sortKey === "status") return a.status.localeCompare(b.status) * dir;
      return (a.updatedAt - b.updatedAt) * dir;
    });
    return rows;
  }, [list, filter, q, sortKey, sortDir]);
  const cats = terms.filter((t) => t.taxonomy === "category");

  const save = () => {
    if (!editing) return;
    upsertPost({
      ...editing,
      slug: slugify(editing.slug || editing.title),
      updatedAt: Date.now(),
    });
    setMsg("نوشته ذخیره شد");
    setEditing(null);
    refresh();
    setTimeout(() => setMsg(""), 2000);
  };

  const bulkTrash = () => {
    if (!selected.length || !confirm(`انتقال ${selected.length} مورد به زباله‌دان؟`)) return;
    selected.forEach((id) => trashPost(id));
    setSelected([]);
    refresh();
  };

  const toggleCat = (id: string) => {
    if (!editing) return;
    const set = new Set(editing.categoryIds || []);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setEditing({ ...editing, categoryIds: [...set] });
  };

  const toggleSort = (key: "title" | "status" | "date") => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "title" ? "asc" : "desc");
    }
  };
  const sortMark = (key: "title" | "status" | "date") =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  if (editing) {
    return (
      <div className="max-w-3xl" dir="rtl">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditing(null)} className="text-sm text-link">
            ← همه نوشته‌ها
          </button>
          <button type="button" onClick={save} className="btn btn-cta px-4 py-2 text-sm">
            به‌روزرسانی
          </button>
          <select
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm"
            value={editing.status}
            onChange={(e) => setEditing({ ...editing, status: e.target.value as CmsStatus })}
          >
            <option value="draft">پیش‌نویس</option>
            <option value="publish">منتشرشده</option>
            <option value="private">خصوصی</option>
          </select>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={!!editing.sticky}
              onChange={(e) => setEditing({ ...editing, sticky: e.target.checked })}
            />
            سنجاق‌شده
          </label>
          {editing.status === "publish" && (
            <>
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs"
                onClick={() => {
                  addPageToMenu("header", {
                    label: editing.title,
                    href: publicPageHref(editing.slug),
                  });
                  setMsg("به منوی هدر اضافه شد");
                  setTimeout(() => setMsg(""), 2000);
                }}
              >
                + منوی هدر
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs"
                onClick={() => {
                  addPageToMenu("footer", {
                    label: editing.title,
                    href: publicPageHref(editing.slug),
                  });
                  setMsg("به منوی فوتر اضافه شد");
                  setTimeout(() => setMsg(""), 2000);
                }}
              >
                + منوی فوتر
              </button>
            </>
          )}
        </div>
        {msg && <p className="mb-2 text-sm text-green-700">{msg}</p>}

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-[var(--secondary)]">عنوان</label>
            <input
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">نامک</label>
            <input
              dir="ltr"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 font-mono text-sm"
              value={editing.slug}
              onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">دیدگاه</label>
            <select
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.commentStatus || "open"}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  commentStatus: e.target.value as "open" | "closed",
                })
              }
            >
              <option value="open">باز</option>
              <option value="closed">بسته</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-[var(--secondary)]">خلاصه</label>
            <textarea
              rows={2}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.excerpt || ""}
              onChange={(e) => setEditing({ ...editing, excerpt: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-[var(--secondary)]">تصویر شاخص</label>
            <div className="flex gap-2">
              <input
                dir="ltr"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
                value={editing.featuredImage || ""}
                onChange={(e) => setEditing({ ...editing, featuredImage: e.target.value })}
              />
              <button
                type="button"
                className="rounded-xl border border-[var(--border)] px-3 text-xs"
                onClick={() => setFeatPicker(true)}
              >
                رسانه
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">SEO عنوان</label>
            <input
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.seoTitle || ""}
              onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--secondary)]">SEO توضیح</label>
            <input
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={editing.seoDescription || ""}
              onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-[var(--secondary)]">برچسب‌ها</label>
            <input
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
              value={(editing.tags || []).join("، ")}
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
          {cats.length > 0 && (
            <div className="sm:col-span-2">
              <label className="mb-2 block text-xs text-[var(--secondary)]">دسته‌ها</label>
              <div className="flex flex-wrap gap-2">
                {cats.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={(editing.categoryIds || []).includes(c.id)}
                      onChange={() => toggleCat(c.id)}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <h3 className="mb-2 text-sm font-semibold">محتوا</h3>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--secondary)]">قالب آماده:</span>
          {PAGE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              title={tpl.description}
              className="rounded-full border border-[var(--border)] px-3 py-1 text-[11px] hover:bg-[var(--muted)]"
              onClick={() => {
                if (
                  editing.blocks.length > 0 &&
                  !confirm("بلوک‌های فعلی با قالب جایگزین شوند؟")
                )
                  return;
                setEditing({ ...editing, blocks: applyTemplate(tpl.id) });
              }}
            >
              {tpl.name}
            </button>
          ))}
        </div>
        <BlockEditor
          blocks={editing.blocks}
          onChange={(blocks) => setEditing({ ...editing, blocks })}
        />
        <MediaPicker
          open={featPicker}
          onClose={() => setFeatPicker(false)}
          onSelect={(src) => setEditing({ ...editing, featuredImage: src })}
        />
        <RevisionsPanel
          parentId={editing.id}
          onRestored={() => {
            refresh();
            const fresh = loadPosts().find((x) => x.id === editing.id);
            if (fresh) setEditing({ ...fresh, blocks: [...fresh.blocks] });
          }}
        />
      </div>
    );
  }

  const tabs: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: "همه", n: counts.all - counts.trash },
    { id: "publish", label: "منتشرشده", n: counts.publish },
    { id: "draft", label: "پیش‌نویس", n: counts.draft },
    { id: "trash", label: "زباله‌دان", n: counts.trash },
  ];

  return (
    <div className="max-w-4xl" dir="rtl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">نوشته‌ها</h1>
          <p className="text-sm text-[var(--secondary)]">Posts</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(emptyPost())}
          className="btn btn-cta px-4 py-2 text-sm"
        >
          افزودن نوشته
        </button>
      </div>
      {msg && <p className="mb-2 text-sm text-green-700">{msg}</p>}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={filter === t.id ? "font-semibold" : "text-link"}
          >
            {t.label} ({t.n})
          </button>
        ))}
        <input
          className="mr-auto min-w-[10rem] flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm max-w-xs"
          placeholder="جستجو عنوان / نامک / برچسب…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-[var(--muted)] px-3 py-2 text-sm">
          <span>{selected.length} انتخاب‌شده</span>
          {filter === "trash" ? (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                if (!confirm(`بازیابی ${selected.length} مورد؟`)) return;
                bulkRestorePosts(selected, "draft");
                setSelected([]);
                refresh();
              }}
            >
              بازیابی گروهی
            </button>
          ) : (
            <button type="button" className="text-red-600" onClick={bulkTrash}>
              زباله‌دان
            </button>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="w-full text-sm">
          <thead className="bg-[var(--muted)] text-right">
            <tr>
              <th className="w-8 p-2">
                <input
                  type="checkbox"
                  checked={visible.length > 0 && selected.length === visible.length}
                  onChange={(e) =>
                    setSelected(e.target.checked ? visible.map((p) => p.id) : [])
                  }
                />
              </th>
              <th className="p-2">
                <button type="button" className="font-semibold" onClick={() => toggleSort("title")}>
                  عنوان{sortMark("title")}
                </button>
              </th>
              <th className="p-2">
                <button type="button" className="font-semibold" onClick={() => toggleSort("status")}>
                  وضعیت{sortMark("status")}
                </button>
              </th>
              <th className="p-2">
                <button type="button" className="font-semibold" onClick={() => toggleSort("date")}>
                  تاریخ{sortMark("date")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-[var(--secondary)]">
                  موردی نیست.
                </td>
              </tr>
            ) : (
              visible.map((p) => (
                <tr key={p.id} className="border-t border-[var(--border)] hover:bg-[var(--muted)]/40">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={(e) =>
                        setSelected((s) =>
                          e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)
                        )
                      }
                    />
                  </td>
                  <td className="p-2">
                    <button
                      type="button"
                      className="font-medium text-link"
                      onClick={() => setEditing({ ...p, blocks: [...p.blocks] })}
                    >
                      {p.sticky ? "📌 " : ""}
                      {p.title || "(بدون عنوان)"}
                    </button>
                    <div className="mt-1 flex gap-2 text-xs text-[var(--secondary)]">
                      <button type="button" onClick={() => setEditing({ ...p, blocks: [...p.blocks] })}>
                        ویرایش
                      </button>
                      {p.status === "publish" && (
                        <Link href={publicPageHref(p.slug)} target="_blank">
                          نمایش
                        </Link>
                      )}
                      {p.status !== "trash" ? (
                        <button
                          type="button"
                          className="text-red-600"
                          onClick={() => {
                            trashPost(p.id);
                            refresh();
                          }}
                        >
                          زباله
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="text-link"
                            onClick={() => {
                              restorePost(p.id, "draft");
                              refresh();
                            }}
                          >
                            بازیابی
                          </button>
                          <button
                            type="button"
                            className="text-red-600"
                            onClick={() => {
                              if (confirm("حذف دائم؟")) {
                                removePost(p.id);
                                refresh();
                              }
                            }}
                          >
                            حذف دائم
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="p-2 text-xs">{statusLabel(p.status)}</td>
                  <td className="p-2 text-xs text-[var(--secondary)]">
                    {new Date(p.updatedAt).toLocaleDateString("fa-IR")}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function statusLabel(s: string) {
  return (
    { publish: "منتشرشده", draft: "پیش‌نویس", private: "خصوصی", trash: "زباله" }[s] || s
  );
}
