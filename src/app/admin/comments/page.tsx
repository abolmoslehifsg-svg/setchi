"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminAuthMode } from "@/lib/admin-auth";
import { deleteCommentRemote, listAllCommentsRemote } from "@/lib/comments-remote";
import { formatCommentTime, getCommentScore, type StyleComment } from "@/lib/comments";

/** Moderation of the Supabase `style_comments` table (delete enforced by RLS: admin only for others' comments). */
export default function AdminCommentsPage() {
  const supabase = adminAuthMode() === "supabase";
  const [list, setList] = useState<StyleComment[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    const r = await listAllCommentsRemote();
    if (r.ok) {
      setList(r.data);
      setStatus("ready");
      setError("");
    } else {
      setError(r.error);
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    if (supabase) void load();
  }, [supabase, load]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? list.filter((c) => c.body.toLowerCase().includes(s) || c.authorDisplayName.toLowerCase().includes(s) || c.targetId.toLowerCase().includes(s)) : list;
  }, [list, q]);

  if (!supabase)
    return (
      <div className="max-w-4xl" dir="rtl">
        <h1 className="text-2xl font-bold">دیدگاه‌ها</h1>
        <p role="status" className="mt-2 text-sm text-[var(--secondary)]">این صفحه فقط با اتصال Supabase کار می‌کند. در حالت نمایشی از «CMS قدیمی ← دیدگاه‌ها» استفاده کنید.</p>
      </div>
    );

  const remove = async (c: StyleComment) => {
    if (!confirm("حذف این دیدگاه و ریپلای‌های آن؟")) return;
    setBusy(true);
    const r = await deleteCommentRemote(c.id);
    setBusy(false);
    if (!r.ok) return setNotice(r.error);
    setNotice("");
    await load();
  };

  return (
    <div className="max-w-4xl" dir="rtl">
      <h1 className="text-2xl font-bold">دیدگاه‌ها</h1>
      <p className="mb-4 text-sm text-[var(--secondary)]">نظرهای واقعی کاربران که در دیتابیس ذخیره شده‌اند.</p>
      {notice && <p role="alert" className="mb-3 text-sm text-red-600">{notice}</p>}
      {status === "loading" && <p className="text-sm text-[var(--secondary)]">در حال بارگذاری…</p>}
      {status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {error}{" "}
          <button type="button" className="underline" onClick={() => void load()}>
            تلاش دوباره
          </button>
        </p>
      )}
      {status === "ready" && (
        <>
          <input className="mb-4 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm" placeholder="جستجو…" value={q} onChange={(e) => setQ(e.target.value)} />
          {filtered.length === 0 ? (
            <p className="text-sm text-[var(--secondary)]">دیدگاهی نیست.</p>
          ) : (
            <ul className="space-y-3">
              {filtered.map((c) => {
                const sc = getCommentScore(c);
                return (
                  <li key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--secondary)]">
                      <span className="font-medium text-[var(--foreground)]">{c.authorDisplayName}</span>
                      <span>{formatCommentTime(c.createdAt)}</span>
                      <span>{c.targetType === "outfit" ? "استایل" : "محصول"} · {c.targetId}</span>
                      {c.parentId && <span>ریپلای</span>}
                      <span>▲{sc.likes} ▼{sc.dislikes}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{c.body}</p>
                    <button type="button" disabled={busy} className="mt-2 text-xs text-red-600" onClick={() => void remove(c)}>
                      حذف
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
