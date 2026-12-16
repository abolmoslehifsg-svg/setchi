"use client";

import { ADMIN_CONFIG } from "./admin-config";
import { hashPassword, isHashed, verifyPassword } from "./auth/password";
import { readJson, readList, removeKey, writeJson } from "./storage";
import { getProfile, getSessionSnapshot, getSessionUser, signIn, signOut, toAuthFailure } from "./marketplace/auth";
import { isSupabaseConfigured } from "./supabase/client";

/**
 * Two modes, chosen at build time (same switch as the storefront):
 *  - "supabase": the admin signs in with Supabase Auth and is admitted only if `profiles.role` is admin/super_admin
 *    (read through RLS with the user's own JWT). localStorage/sessionStorage are NEVER consulted, so editing them
 *    grants nothing. NOTE: the admin pages still keep their data in the browser (demo stores); only the DB-side
 *    operations (RLS/RPC) are truly protected — see BUG_REVIEW "Admin architecture".
 *  - "local": demo only. Browser-only credentials are not a security boundary.
 */
export const adminAuthMode = (): "supabase" | "local" => (isSupabaseConfigured() ? "supabase" : "local");

export type AdminRole = "owner" | "admin";

export type AdminAccount = {
  username: string;
  /** PBKDF2 hash (legacy plaintext values are upgraded on first successful login). */
  password: string;
  role: "admin";
  createdAt: number;
};

export type AdminSession = {
  username: string;
  role: AdminRole;
};

type Result = { ok: boolean; error?: string };

const MIN_PASSWORD = 6;
const ERR_SHORT = `رمز حداقل ${MIN_PASSWORD} کاراکتر باشد`;

const norm = (u: string) => u.trim().replace(/^@/, "").toLowerCase();
const OWNER = norm(ADMIN_CONFIG.ownerUsername);

// ---------- owner password ----------

function storedOwnerPassword(): string {
  const override = readJson<string | null>(ADMIN_CONFIG.ownerPasswordKey, null);
  return typeof override === "string" && override ? override : ADMIN_CONFIG.ownerPassword;
}

export async function setOwnerPassword(next: string): Promise<Result> {
  const p = next;
  if (p.trim().length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
  writeJson(ADMIN_CONFIG.ownerPasswordKey, await hashPassword(p));
  return { ok: true };
}

// ---------- admin accounts ----------

export function listAdmins(): AdminAccount[] {
  return readList<AdminAccount>(ADMIN_CONFIG.adminsKey).filter((a) => a?.username && a.role === "admin");
}

const saveAdmins = (list: AdminAccount[]) => writeJson(ADMIN_CONFIG.adminsKey, list);

export async function addAdmin(username: string, password: string): Promise<Result> {
  const u = norm(username);
  const p = password;
  if (!u) return { ok: false, error: "نام کاربری لازم است" };
  if (p.trim().length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
  if (u === OWNER) return { ok: false, error: "این نام متعلق به مالک است" };
  const list = listAdmins();
  if (list.some((a) => norm(a.username) === u)) return { ok: false, error: "این ادمین از قبل هست" };
  list.push({ username: u, password: await hashPassword(p), role: "admin", createdAt: Date.now() });
  saveAdmins(list);
  return { ok: true };
}

export function removeAdmin(username: string): void {
  const u = norm(username);
  saveAdmins(listAdmins().filter((a) => norm(a.username) !== u));
}

export async function updateAdminPassword(username: string, password: string): Promise<Result> {
  const u = norm(username);
  const p = password;
  if (p.trim().length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
  const list = listAdmins();
  const i = list.findIndex((a) => norm(a.username) === u);
  if (i < 0) return { ok: false, error: "ادمین پیدا نشد" };
  list[i] = { ...list[i], password: await hashPassword(p) };
  saveAdmins(list);
  return { ok: true };
}

// ---------- login ----------

/**
 * Passwords are compared exactly as typed. Records written by older versions stored the TRIMMED password, and mobile
 * keyboards often append a space, so a second attempt with the trimmed value is made (only when it differs).
 */
async function matches(password: string, stored: unknown): Promise<boolean> {
  if (typeof stored !== "string" || !stored) return false;
  if (await verifyPassword(password, stored)) return true;
  const t = password.trim();
  return t !== password && t.length > 0 && (await verifyPassword(t, stored));
}

/** True when a password has been provisioned in THIS browser (the local demo has no default password). */
export function localOwnerProvisioned(): boolean {
  return storedOwnerPassword() !== "";
}

export type AdminLoginResult =
  | { ok: true; session: AdminSession }
  | { ok: false; reason: "empty" | "invalid" | "network" | "not_configured" | "unavailable" };

async function checkLocalCredentials(username: string, password: string): Promise<AdminSession | null> {
  const u = norm(username);
  if (!u || !password) return null;

  if (u === OWNER) {
    const stored = storedOwnerPassword();
    if (!(await matches(password, stored))) return null;
    if (!isHashed(stored)) writeJson(ADMIN_CONFIG.ownerPasswordKey, await hashPassword(password));
    return { username: u, role: "owner" };
  }

  const list = listAdmins();
  const i = list.findIndex((a) => norm(a.username) === u);
  if (i < 0 || !(await matches(password, list[i].password))) return null;
  if (!isHashed(list[i].password)) {
    list[i] = { ...list[i], password: await hashPassword(password) };
    saveAdmins(list);
  }
  return { username: u, role: "admin" };
}

async function loadSupabaseAdmin(): Promise<AdminSession | null> {
  try {
    // No stored session ⇒ nobody to check: avoids a network round-trip for every anonymous visitor (AdminBar runs site-wide).
    if (!(await getSessionSnapshot())) return null;
    const profile = await getProfile();
    if (!profile || (profile.role !== "admin" && profile.role !== "super_admin")) return null;
    const user = await getSessionUser();
    return { username: user?.email ?? "admin", role: profile.role === "super_admin" ? "owner" : "admin" };
  } catch {
    return null;
  }
}

/** Supabase mode: the verified admin (never persisted in the browser by us). */
let verifiedAdmin: AdminSession | null = null;

/** Re-validates the current admin with the server. In local mode it just reads the demo session. */
export async function refreshAdminSession(): Promise<AdminSession | null> {
  if (adminAuthMode() === "local") return getAdminSession();
  verifiedAdmin = await loadSupabaseAdmin();
  return verifiedAdmin;
}

/**
 * Single login entry point. Errors are deliberately generic ("invalid") for wrong user / wrong password /
 * not-an-admin, so the form never reveals which part failed or whether an account exists.
 */
export async function loginAdmin(username: string, password: string): Promise<AdminLoginResult> {
  if (!username.trim() || !password) return { ok: false, reason: "empty" };
  if (adminAuthMode() === "local") {
    const session = await checkLocalCredentials(username, password).catch(() => null);
    return session ? { ok: true, session } : { ok: false, reason: "invalid" };
  }
  try {
    await signIn(username.trim(), password);
  } catch (e) {
    const kind = toAuthFailure(e).kind;
    if (kind === "network") return { ok: false, reason: "network" };
    if (kind === "not_configured") return { ok: false, reason: "not_configured" };
    if (kind === "rate_limited") return { ok: false, reason: "unavailable" };
    return { ok: false, reason: "invalid" };
  }
  const session = await refreshAdminSession();
  if (!session) {
    await signOut(); // a customer/seller must not stay signed in through the admin form
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, session };
}

/** @deprecated kept for the demo-mode tests/pages; use `loginAdmin`. Local credentials only. */
export async function checkAdminCredentials(username: string, password: string): Promise<AdminSession | null> {
  return checkLocalCredentials(username, password);
}

// ---------- session ----------

export function setAdminSession(session: AdminSession): void {
  if (adminAuthMode() === "supabase") return; // the Supabase session is the only source of truth
  writeJson(ADMIN_CONFIG.sessionKey, session, "session");
}

export function clearAdminSession(): void {
  removeKey(ADMIN_CONFIG.sessionKey, "session");
  if (adminAuthMode() === "supabase") {
    verifiedAdmin = null;
    void signOut();
  }
}

/** A session is only valid while its account still exists (removed admins are logged out). */
export function getAdminSession(): AdminSession | null {
  if (adminAuthMode() === "supabase") return verifiedAdmin; // never read from browser storage
  const s = readJson<Partial<AdminSession> | null>(ADMIN_CONFIG.sessionKey, null, "session");
  if (!s?.username || !s.role) return null;
  const u = norm(s.username);
  if (s.role === "owner") return u === OWNER ? { username: u, role: "owner" } : null;
  if (s.role === "admin") {
    return listAdmins().some((a) => norm(a.username) === u) ? { username: u, role: "admin" } : null;
  }
  return null;
}

export const isAdminLoggedIn = () => getAdminSession() != null;
export const isOwner = () => getAdminSession()?.role === "owner";
