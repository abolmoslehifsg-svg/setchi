import { DEFAULT_SITE_CONTENT, type SiteContent } from "@/lib/site-content";

/** The single place that turns the CMS fields (site-content) into validated, public contact options. */
export type ContactSettings = {
  email: string | null;
  phone: string | null;
  /** value for a `tel:` link, or null when `phone` is not a plausible number */
  phoneTel: string | null;
  telegramUrl: string | null;
  telegramLabel: string;
};

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
const TELEGRAM_HOSTS = new Set(["t.me", "telegram.me", "telegram.dog"]);

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length > 0 && s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

/** Digits with optional leading +; spaces, dashes, dots and parentheses are ignored. */
export function normalizeTel(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/[\s\-.()]/g, "");
  if (!/^\+?\d{7,15}$/.test(s)) return null;
  if (/^09\d{9}$/.test(s)) return `+98${s.slice(1)}`; // Iranian mobile written locally
  if (/^0098\d{10}$/.test(s)) return `+${s.slice(2)}`;
  return s;
}

/** Only https links to Telegram are accepted; anything else (javascript:, other hosts, http) is dropped. */
export function normalizeTelegramUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && TELEGRAM_HOSTS.has(u.hostname.toLowerCase()) && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

export function resolveContact(c?: Partial<SiteContent> | null): ContactSettings {
  const src = c ?? DEFAULT_SITE_CONTENT;
  const phone = typeof src.contactPhone === "string" && src.contactPhone.trim() ? src.contactPhone.trim() : null;
  const label = typeof src.telegramLabel === "string" ? src.telegramLabel.trim() : "";
  return {
    email: normalizeEmail(src.contactEmail),
    phone,
    phoneTel: normalizeTel(phone),
    telegramUrl: normalizeTelegramUrl(src.telegramUrl),
    telegramLabel: label || "تلگرام",
  };
}

export const hasAnyContact = (s: ContactSettings) => Boolean(s.email || s.phone || s.telegramUrl);
