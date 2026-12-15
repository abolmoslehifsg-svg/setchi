"use client";

import type { Session, User } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Profile } from "./types";

/**
 * Supabase Auth for customers. Roles are NEVER taken from the browser: sign-up only sends a display name
 * (user metadata) and the `handle_new_user` trigger always creates the profile with role `customer`.
 * Whatever role the UI shows comes from `profiles.role` (see `getProfile`).
 */

export type AuthFailureKind =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "already_registered"
  | "weak_password"
  | "rate_limited"
  | "network"
  | "not_configured"
  | "unknown";

export class AuthFailure extends Error {
  constructor(public kind: AuthFailureKind, message: string) {
    super(message);
    this.name = "AuthFailure";
  }
}

const AUTH_MESSAGES: Record<AuthFailureKind, string> = {
  invalid_credentials: "ایمیل یا رمز عبور اشتباه است.",
  email_not_confirmed: "ایمیل هنوز تأیید نشده است؛ لینک ارسال‌شده به ایمیلت را باز کن.",
  already_registered: "با این ایمیل قبلاً ثبت‌نام شده است؛ وارد شو.",
  weak_password: "رمز عبور به‌اندازه کافی قوی نیست.",
  rate_limited: "تعداد تلاش‌ها زیاد بود؛ کمی بعد دوباره امتحان کن.",
  network: "ارتباط با سرور برقرار نشد؛ اینترنت را بررسی کن و دوباره تلاش کن.",
  not_configured: "اتصال به سرور پیکربندی نشده است.",
  unknown: "خطای ناشناخته؛ دوباره تلاش کن.",
};

type AuthErrorLike = { message?: string; code?: string; status?: number; name?: string };

/** Maps a Supabase Auth error (code first, message as a fallback for older servers) to a failure kind. */
export function classifyAuthError(e: unknown): AuthFailureKind {
  const err = (e ?? {}) as AuthErrorLike;
  const code = String(err.code ?? "");
  const msg = String(err.message ?? "");
  if (err instanceof AuthFailure) return err.kind;
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) return "invalid_credentials";
  if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) return "email_not_confirmed";
  if (code === "user_already_exists" || code === "email_exists" || /already (been )?registered/i.test(msg)) return "already_registered";
  if (code === "weak_password" || /password (should|must)|weak password/i.test(msg)) return "weak_password";
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || err.status === 429) return "rate_limited";
  if (
    err.name === "AuthRetryableFetchError" ||
    err.status === 0 ||
    /failed to fetch|network|fetch failed|load failed/i.test(msg)
  ) {
    return "network";
  }
  return "unknown";
}

export function toAuthFailure(e: unknown): AuthFailure {
  if (e instanceof AuthFailure) return e;
  const kind = classifyAuthError(e);
  return new AuthFailure(kind, AUTH_MESSAGES[kind]);
}

function requireClient() {
  const sb = getSupabase();
  if (!sb) throw new AuthFailure("not_configured", AUTH_MESSAGES.not_configured);
  return sb;
}

/** Where the e-mail confirmation link should land (works under a GitHub-Pages style basePath). */
export function emailRedirectUrl(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  return `${window.location.origin}${base}/auth/login/`;
}

export type SignUpOutcome =
  | { status: "signed_in"; user: User; session: Session }
  | { status: "confirmation_required"; user: User };

export async function signUp(email: string, password: string, displayName?: string): Promise<SignUpOutcome> {
  const sb = requireClient();
  let res;
  try {
    res = await sb.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName || "" }, emailRedirectTo: emailRedirectUrl() },
    });
  } catch (e) {
    throw toAuthFailure(e);
  }
  if (res.error) throw toAuthFailure(res.error);
  const { user, session } = res.data;
  if (!user) throw new AuthFailure("unknown", AUTH_MESSAGES.unknown);
  // With e-mail confirmation on, Supabase hides "already registered" behind a user with NO identities.
  if (Array.isArray(user.identities) && user.identities.length === 0) {
    throw new AuthFailure("already_registered", AUTH_MESSAGES.already_registered);
  }
  return session ? { status: "signed_in", user, session } : { status: "confirmation_required", user };
}

export async function signIn(email: string, password: string) {
  const sb = requireClient();
  let res;
  try {
    res = await sb.auth.signInWithPassword({ email, password });
  } catch (e) {
    throw toAuthFailure(e);
  }
  if (res.error) throw toAuthFailure(res.error);
  return res.data;
}

/** Clears the real session on this device even when the network is down (`scope: "local"`). */
export async function signOut() {
  const sb = getSupabase();
  if (!sb) return;
  try {
    await sb.auth.signOut({ scope: "local" });
  } catch {
    // the local session is removed before the revoke request is sent; a failed revoke must not block logout
  }
}

/** Server-validated user (hits Auth). Use for decisions; use `getSessionSnapshot` for cheap UI state. */
export async function getSessionUser() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.auth.getUser();
  if (error) return null;
  return data.user;
}

/** Locally stored (auto-refreshed) session; fast, suitable for rendering. */
export async function getSessionSnapshot(): Promise<Session | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

/** Subscribes to sign-in / sign-out / token-refresh / expiry. Returns an unsubscribe function. */
export function onAuthChange(cb: (session: Session | null) => void): () => void {
  const sb = getSupabase();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}

export async function getProfile(): Promise<Profile | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const user = await getSessionUser();
  if (!user) return null;
  const { data, error } = await sb.from("profiles").select("id, role, display_name, phone, avatar_url").eq("id", user.id).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export function marketplaceReady() {
  return isSupabaseConfigured();
}
