"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, getSupabase } from "@/lib/supabase/client";
import {
  AuthFailure,
  getSessionSnapshot,
  onAuthChange,
  signIn,
  signOut,
  signUp,
  toAuthFailure,
} from "@/lib/marketplace/auth";
import { getUserSession, loginUser, logoutUser, registerUser, USER_AUTH_EVENT } from "@/lib/user-auth";

/**
 * One customer-session facade for the storefront.
 *
 *  - Supabase configured  -> the ONLY source of truth is the Supabase Auth session. The local demo
 *    account store (`user-auth.ts`) is never consulted, so a forged localStorage entry can not log anyone in.
 *  - Not configured       -> the local demo auth keeps working (demo mode).
 */
export type CustomerSession = {
  /** auth.users.id — present only for real (Supabase) sessions */
  id?: string;
  /** e-mail for real sessions, demo username otherwise (kept for the existing comment/UI code) */
  username: string;
  displayName: string;
  source: "supabase" | "local";
};

export type AuthMode = "supabase" | "local";
export const authMode = (): AuthMode => (isSupabaseConfigured() ? "supabase" : "local");

export type CustomerAuthResult =
  | { ok: true; session?: CustomerSession; needsEmailConfirmation?: boolean }
  | { ok: false; error: string; kind?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Display name for the header etc. comes from `profiles` (RLS: own row), falling back to auth metadata / e-mail. */
async function toSession(s: Session): Promise<CustomerSession> {
  const email = s.user.email ?? "";
  let displayName = String((s.user.user_metadata as Record<string, unknown> | null)?.display_name ?? "") || email;
  try {
    const sb = getSupabase();
    const { data } = sb
      ? await sb.from("profiles").select("display_name").eq("id", s.user.id).maybeSingle()
      : { data: null };
    const fromProfile = (data as { display_name?: string | null } | null)?.display_name;
    if (fromProfile) displayName = fromProfile;
  } catch {
    // profile unreadable: the metadata/e-mail fallback is fine for display
  }
  return { id: s.user.id, username: email, displayName, source: "supabase" };
}

export async function registerCustomer(input: {
  email?: string;
  username?: string;
  password: string;
  displayName?: string;
}): Promise<CustomerAuthResult> {
  if (authMode() === "local") {
    const r = await registerUser(input.username ?? "", input.password, input.displayName);
    return r.ok
      ? { ok: true, session: r.session && { ...r.session, source: "local" } }
      : { ok: false, error: r.error ?? "ثبت‌نام ناموفق" };
  }
  const email = (input.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "ایمیل معتبر وارد کن.", kind: "validation" };
  if (input.password.length < 6) return { ok: false, error: "رمز حداقل ۶ کاراکتر باشد.", kind: "weak_password" };
  try {
    const out = await signUp(email, input.password, input.displayName?.trim());
    if (out.status === "confirmation_required") return { ok: true, needsEmailConfirmation: true };
    return { ok: true, session: await toSession(out.session) };
  } catch (e) {
    const f = toAuthFailure(e);
    return { ok: false, error: f.message, kind: f.kind };
  }
}

export async function loginCustomer(input: { email?: string; username?: string; password: string }): Promise<CustomerAuthResult> {
  if (authMode() === "local") {
    const r = await loginUser(input.username ?? "", input.password);
    return r.ok
      ? { ok: true, session: r.session && { ...r.session, source: "local" } }
      : { ok: false, error: r.error ?? "ورود ناموفق" };
  }
  const email = (input.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "ایمیل معتبر وارد کن.", kind: "validation" };
  try {
    const data = await signIn(email, input.password);
    return { ok: true, session: data.session ? await toSession(data.session) : undefined };
  } catch (e) {
    const f: AuthFailure = toAuthFailure(e);
    return { ok: false, error: f.message, kind: f.kind };
  }
}

/** Real logout: clears the Supabase session (even offline) and, in demo mode, the local demo session. */
export async function logoutCustomer(): Promise<void> {
  if (authMode() === "supabase") await signOut();
  else logoutUser();
}

/** Reads the current session once (no subscription). */
export async function currentCustomer(): Promise<CustomerSession | null> {
  if (authMode() === "local") {
    const s = getUserSession();
    return s ? { ...s, source: "local" } : null;
  }
  const s = await getSessionSnapshot();
  return s ? toSession(s) : null;
}

/**
 * React hook: the customer session, kept in sync with Supabase `onAuthStateChange` (sign-in, sign-out,
 * token expiry in another tab) — or with the demo auth event in demo mode.
 */
export function useCustomerSession(): { user: CustomerSession | null; ready: boolean; refresh: () => void } {
  const [state, setState] = useState<{ user: CustomerSession | null; ready: boolean }>({ user: null, ready: false });

  const refresh = useCallback(() => {
    void currentCustomer().then(
      (user) => setState({ user, ready: true }),
      () => setState({ user: null, ready: true })
    );
  }, []);

  useEffect(() => {
    let active = true;
    const apply = (user: CustomerSession | null) => active && setState({ user, ready: true });
    if (authMode() === "local") {
      const sync = () => apply((() => { const s = getUserSession(); return s ? { ...s, source: "local" as const } : null; })());
      sync();
      window.addEventListener(USER_AUTH_EVENT, sync);
      window.addEventListener("storage", sync);
      return () => {
        active = false;
        window.removeEventListener(USER_AUTH_EVENT, sync);
        window.removeEventListener("storage", sync);
      };
    }
    void currentCustomer().then(apply, () => apply(null));
    const off = onAuthChange((session) => {
      // never call Supabase synchronously inside the auth callback (it can deadlock the client); defer one tick
      if (!session) return apply(null);
      setTimeout(() => void toSession(session).then(apply, () => apply(null)), 0);
    });
    return () => {
      active = false;
      off();
    };
  }, []);

  return { ...state, refresh };
}
