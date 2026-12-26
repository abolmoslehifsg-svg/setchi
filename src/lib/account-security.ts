"use client";

import { getSupabase } from "./supabase/client";

/**
 * Supabase Auth flows: password-reset e-mail, new password after the recovery link, password change, e-mail change.
 * Supabase only sends the e-mail if the redirect URL below is in the project's Auth → URL Configuration allow-list
 * (see docs/CLOUDFLARE_DEPLOYMENT_CHECKLIST.md); that cannot be checked from the app, so success messages say "if the address exists".
 */
export type SecResult = { ok: true } | { ok: false; error: string };
const NO_DB = "اتصال به حساب برقرار نیست.";
const NET = "ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const base = () => (typeof window === "undefined" ? "" : `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`);
const client = () => { try { return getSupabase(); } catch { return null; } };
export const validPassword = (p: string) => p.length >= 8;

export async function requestPasswordReset(email: string): Promise<SecResult> {
  const c = client(); if (!c) return { ok: false, error: NO_DB };
  if (!EMAIL.test(email.trim())) return { ok: false, error: "ایمیل معتبر وارد کن." };
  try {
    const { error } = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${base()}/auth/reset/` });
    return error ? { ok: false, error: error.message || NET } : { ok: true };
  } catch { return { ok: false, error: NET }; }
}

export async function setNewPassword(password: string): Promise<SecResult> {
  const c = client(); if (!c) return { ok: false, error: NO_DB };
  if (!validPassword(password)) return { ok: false, error: "رمز عبور باید حداقل ۸ کاراکتر باشد." };
  try {
    const { error } = await c.auth.updateUser({ password });
    return error ? { ok: false, error: error.message || NET } : { ok: true };
  } catch { return { ok: false, error: NET }; }
}

export async function changeEmail(email: string): Promise<SecResult> {
  const c = client(); if (!c) return { ok: false, error: NO_DB };
  if (!EMAIL.test(email.trim())) return { ok: false, error: "ایمیل معتبر وارد کن." };
  try {
    const { error } = await c.auth.updateUser({ email: email.trim() }, { emailRedirectTo: `${base()}/account/settings/` });
    return error ? { ok: false, error: error.message || NET } : { ok: true };
  } catch { return { ok: false, error: NET }; }
}
