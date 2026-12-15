"use client";

import { hashPassword, isHashed, verifyPassword } from "./auth/password";
import { emit, readJson, readList, removeKey, writeJson } from "./storage";

export type UserAccount = {
  username: string;
  /** PBKDF2 hash (legacy plaintext values are upgraded on first successful login). */
  password: string;
  displayName: string;
  createdAt: number;
};

export type UserSession = {
  username: string;
  displayName: string;
};

type AuthResult = { ok: boolean; error?: string; session?: UserSession };

const USERS_KEY = "setchi_users_v1";
const SESSION_KEY = "setchi_user_session_v1";
export const USER_AUTH_EVENT = "setchi-user-auth-changed";

const MIN_PASSWORD = 6;
const norm = (u: string) => u.trim().replace(/^@/, "").toLowerCase();

function listUsers(): UserAccount[] {
  return readList<UserAccount>(USERS_KEY).filter((u) => u?.username);
}

function setUserSession(session: UserSession): void {
  writeJson(SESSION_KEY, session);
  emit(USER_AUTH_EVENT);
}

export async function registerUser(
  username: string,
  password: string,
  displayName?: string
): Promise<AuthResult> {
  const u = norm(username);
  const p = password.trim();
  const name = (displayName || username).trim() || u;

  if (!u) return { ok: false, error: "نام کاربری لازم است" };
  if (u.length < 3) return { ok: false, error: "نام کاربری حداقل ۳ کاراکتر باشد" };
  if (!/^[a-z0-9._-]+$/i.test(u)) return { ok: false, error: "فقط حروف لاتین، عدد و . _ - مجاز است" };
  if (p.length < MIN_PASSWORD) return { ok: false, error: `رمز حداقل ${MIN_PASSWORD} کاراکتر باشد` };

  const list = listUsers();
  if (list.some((a) => norm(a.username) === u)) return { ok: false, error: "این نام کاربری قبلاً ثبت شده" };

  list.push({ username: u, password: await hashPassword(p), displayName: name, createdAt: Date.now() });
  if (!writeJson(USERS_KEY, list)) return { ok: false, error: "فضای مرورگر پر است" };

  const session = { username: u, displayName: name };
  setUserSession(session);
  return { ok: true, session };
}

export async function loginUser(username: string, password: string): Promise<AuthResult> {
  const u = norm(username);
  const list = listUsers();
  const i = list.findIndex((a) => norm(a.username) === u);
  if (i < 0 || !(await verifyPassword(password, list[i].password))) {
    return { ok: false, error: "نام کاربری یا رمز اشتباه است" };
  }
  if (!isHashed(list[i].password)) {
    list[i] = { ...list[i], password: await hashPassword(password) };
    writeJson(USERS_KEY, list);
  }
  const session = { username: list[i].username, displayName: list[i].displayName || list[i].username };
  setUserSession(session);
  return { ok: true, session };
}

export function logoutUser(): void {
  removeKey(SESSION_KEY);
  emit(USER_AUTH_EVENT);
}

export function getUserSession(): UserSession | null {
  const s = readJson<Partial<UserSession> | null>(SESSION_KEY, null);
  if (!s?.username) return null;
  return { username: s.username, displayName: s.displayName || s.username };
}

/** True when this browser still holds demo accounts from before Supabase Auth (they can NOT log in to the real backend). */
export function hasLegacyLocalAccounts(): boolean {
  return listUsers().length > 0;
}
