"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  adminDeleteComment,
  adminDeleteComments,
  formatCommentTime,
  getCommentScore,
  listAllComments,
  type StyleComment,
} from "@/lib/comments";

export default function CmsCommentsAdmin() {
  const [list, setList] = useState<StyleComment[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = () => setList(listAllComments());
  useEffect(() => {
    refresh();
  }, []);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter(
      (c) =>
        c.body.toLowerCase().includes(s) ||
        c.authorUsername.toLowerCase().includes(s) ||
        c.targetId.toLowerCase().includes(s)
    );
  }, [list, q]);

  const bulkDel = () => {
    if (!selected.length || !confirm(`حذف ${selected.length} دیدگاه؟`)) return;
    const n = adminDeleteComments(selected);
    setNotice(n === selected.length ? "" : n === 0 ? "حذف ناموفق بود؛ هیچ دیدگاهی حذف نشد." : `فقط ${n} از ${selected.length} دیدگاه حذف شد.`);
    setSelected([]);
    refresh();
  };

  return (
    <div className="max-w-4xl" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">دیدگاه‌ها</h1>
        <p className="text-sm text-[var(--secondary)]">
          مدیریت نظرات روی استایل و محصول — شبیه Comments وردپرس
        </p>
        <p className="text-xs text-[var(--secondary)] mt-1">توجه: نظرها فقط در حافظه‌ی همین مرورگر ذخیره می‌شوند (نه روی سرور) و برای بازدیدکنندگان دیگر دیده نمی‌شوند.</p>
        {notice && <p role="alert" className="mt-2 text-sm text-red-600">{notice}</p>}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          className="min-w-[12rem] flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
          placeholder="جستجو در متن / کاربر / هدف…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="text-xs text-[var(--secondary)]">{filtered.length} مورد</span>
      </div>

      {selected.length > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-lg bg-[var(--muted)] px-3 py-2 text-sm">
          <span>{selected.length} انتخاب‌شده</span>
          <button type="button" className="text-red-600" onClick={bulkDel}>
            حذف گروهی
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="text-sm text-[var(--secondary)]">دیدگاهی نیست.</p>
      ) : (
        <ul className="space-y-3">
          {filtered.map((c) => {
            const score = getCommentScore(c);
            return (
              <li
                key={c.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selected.includes(c.id)}
                    onChange={(e) =>
                      setSelected((s) =>
                        e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)
                      )
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--secondary)]">
                      <span className="font-medium text-[var(--foreground)]">
                        @{c.authorUsername}
                      </span>
                      <span>{formatCommentTime(c.createdAt)}</span>
                      <span>
                        {c.targetType === "outfit" ? "استایل" : "محصول"} · {c.targetId}
                      </span>
                      {c.parentId && <span className="text-amber-700">ریپلای</span>}
                      <span>
                        ▲{score.likes} ▼{score.dislikes}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{c.body}</p>
                    <div className="mt-2 flex gap-3 text-xs">
                      {c.targetType === "outfit" && (
                        <Link
                          href={`/view/?id=${encodeURIComponent(c.targetId)}`}
                          className="text-link"
                          target="_blank"
                        >
                          مشاهده هدف
                        </Link>
                      )}
                      <button
                        type="button"
                        className="text-red-600"
                        onClick={() => {
                          if (confirm("حذف این دیدگاه و ریپلای‌های مستقیم؟")) {
                            const r = adminDeleteComment(c.id);
                            setNotice(r.ok ? "" : r.error || "حذف ناموفق بود");
                            refresh();
                          }
                        }}
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
