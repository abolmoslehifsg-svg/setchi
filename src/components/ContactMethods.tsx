"use client";

import { useEffect, useRef, useState } from "react";

const EMAIL = "setchisupport@gmail.com";
const PHONE_DISPLAY = "09143692103";
const PHONE_LINK = "+989143692103";
const TELEGRAM_URL = "https://t.me/tenmanogod";

function MailIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>;
}
function PhoneIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-5 w-5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5.5 3.5h3l1.5 4-2 1.5a15 15 0 0 0 7 7l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3.5 5.7a2 2 0 0 1 2-2.2Z" /></svg>;
}
function TelegramIcon() {
  return <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true"><path d="m21.4 4.6-3.2 15c-.24 1.06-.86 1.32-1.74.82l-4.8-3.54-2.32 2.23c-.26.26-.48.48-.98.48l.35-4.9 8.92-8.06c.39-.35-.09-.54-.6-.2L6 13.35l-4.62-1.45c-1-.31-1.02-1 .21-1.48L19.65 3.5c.83-.3 1.56.2 1.75 1.1Z" /></svg>;
}

export function ContactMethods() {
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const phoneMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!phoneMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!phoneMenuRef.current?.contains(event.target as Node)) setPhoneMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPhoneMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [phoneMenuOpen]);

  return (
    <div className="mt-10 grid gap-4 sm:grid-cols-2">
      <a href={`mailto:${EMAIL}`} className="group flex min-w-0 items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--muted)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--muted)] text-[var(--accent)]"><MailIcon /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-[var(--secondary)]">ایمیل</span>
          <span dir="ltr" className="mt-1 block break-all text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--accent)]">{EMAIL}</span>
          <span className="mt-1 block text-xs text-[var(--secondary)]">برای پیام‌ها و درخواست‌های شما</span>
        </span>
      </a>

      <div ref={phoneMenuRef} className="relative rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--muted)] text-[var(--accent)]"><PhoneIcon /></span>
          <div className="min-w-0 flex-1">
            <span className="block text-xs text-[var(--secondary)]">شماره تماس</span>
            <button type="button" aria-expanded={phoneMenuOpen} aria-haspopup="menu" onClick={() => setPhoneMenuOpen((open) => !open)} className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-[var(--foreground)] transition-colors hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
              <span dir="ltr">{PHONE_DISPLAY}</span>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className={`h-4 w-4 transition-transform ${phoneMenuOpen ? "rotate-180" : ""}`} aria-hidden="true"><path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <span className="mt-1 block text-xs text-[var(--secondary)]">برای انتخاب روش ارتباط کلیک کنید</span>
          </div>
        </div>
        {phoneMenuOpen && <div role="menu" aria-label="روش‌های ارتباط با شماره تماس" className="absolute right-4 top-[calc(100%+10px)] z-30 w-52 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-2xl shadow-black/20">
          <a role="menuitem" href={`tel:${PHONE_LINK}`} onClick={() => setPhoneMenuOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[var(--foreground)] transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"><PhoneIcon />تماس تلفنی</a>
          <a role="menuitem" href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" onClick={() => setPhoneMenuOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[var(--foreground)] transition-colors hover:bg-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"><TelegramIcon />ارتباط در تلگرام</a>
        </div>}
      </div>
    </div>
  );
}
