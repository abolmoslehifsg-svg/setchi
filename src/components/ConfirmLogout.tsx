"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Logout trigger with a confirmation dialog: one tap never signs the user out.
 * The trigger button is styled by the caller (`className`); the confirm button is a solid danger colour that stands out from the page background.
 */
export function ConfirmLogout({ onConfirm, className, children, onOpen }: { onConfirm: () => void | Promise<void>; className?: string; children?: ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy]);

  const confirm = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); setOpen(false); }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => { onOpen?.(); setOpen(true); }}>{children}</button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" dir="rtl" onClick={() => !busy && setOpen(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-[var(--foreground)] shadow-xl">
            <h2 id={titleId} className="text-lg font-bold">خروج از حساب؟</h2>
            <p className="mt-2 text-sm text-[var(--secondary)]">مطمئنی می‌خواهی از حساب خارج شوی؟</p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={busy} onClick={() => void confirm()} className="min-h-11 flex-1 rounded-xl bg-[#b42318] px-4 text-sm font-semibold text-white hover:bg-[#912018] disabled:opacity-60">
                {busy ? "در حال خروج…" : "بله، خارج شو"}
              </button>
              <button ref={cancelRef} type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--muted)] px-4 text-sm font-semibold">
                انصراف
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
