"use client";

import { useCallback, useEffect, useState } from "react";
import { applyRevision, loadRevisions } from "@/lib/cms/storage";
import type { CmsRevision } from "@/lib/cms/types";

type Props = {
  parentId: string;
  onRestored?: () => void;
};

export function RevisionsPanel({ parentId, onRestored }: Props) {
  const [list, setList] = useState<CmsRevision[]>([]);
  const [msg, setMsg] = useState("");

  const refresh = useCallback(() => setList(loadRevisions(parentId)), [parentId]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!parentId) return null;

  return (
    <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4" dir="rtl">
      <h3 className="mb-2 text-sm font-semibold">تاریخچه ویرایش</h3>
      <p className="mb-3 text-[10px] text-[var(--secondary)]">
        هر بار ذخیره، نسخه قبلی نگه داشته می‌شود (شبیه Revisions وردپرس).
      </p>
      {msg && <p className="mb-2 text-xs text-green-700">{msg}</p>}
      {list.length === 0 ? (
        <p className="text-xs text-[var(--secondary)]">هنوز revisionای ثبت نشده.</p>
      ) : (
        <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
          {list.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2"
            >
              <div>
                <p className="font-medium">{r.title || "(بدون عنوان)"}</p>
                <p className="text-[10px] text-[var(--secondary)]">
                  {new Date(r.createdAt).toLocaleString("fa-IR")} · {r.blocks?.length || 0} بلوک
                </p>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  if (!confirm("محتوا با این نسخه جایگزین شود؟")) return;
                  const res = applyRevision(r.id);
                  if (res.ok) {
                    setMsg("بازیابی شد");
                    refresh();
                    onRestored?.();
                  } else {
                    setMsg(res.error || "خطا");
                  }
                }}
              >
                بازگردانی
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
