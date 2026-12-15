"use client";

import { ADMIN_CONFIG } from "./admin-config";
import { hashPassword, isHashed, verifyPassword } from "./auth/password";
import { readJson, readList, removeKey, writeJson } from "./storage";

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
  const p = next.trim();
  if (p.length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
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
  const p = password.trim();
  if (!u) return { ok: false, error: "نام کاربری لازم است" };
  if (p.length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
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
  const p = password.trim();
  if (p.length < MIN_PASSWORD) return { ok: false, error: ERR_SHORT };
  const list = listAdmins();
  const i = list.findIndex((a) => norm(a.username) === u);
  if (i < 0) return { ok: false, error: "ادمین پیدا نشد" };
  list[i] = { ...list[i], password: await hashPassword(p) };
  saveAdmins(list);
  return { ok: true };
}

// ---------- login ----------

export async function checkAdminCredentials(
  username: string,
  password: string
): Promise<AdminSession | null> {
  const u = norm(username);
  if (!u || !password) return null;

  if (u === OWNER) {
    const stored = storedOwnerPassword();
    if (!(await verifyPassword(password, stored))) return null;
    if (!isHashed(stored)) writeJson(ADMIN_CONFIG.ownerPasswordKey, await hashPassword(password));
    return { username: u, role: "owner" };
  }

  const list = listAdmins();
  const i = list.findIndex((a) => norm(a.username) === u);
  if (i < 0 || !(await verifyPassword(password, list[i].password))) return null;
  if (!isHashed(list[i].password)) {
    list[i] = { ...list[i], password: await hashPassword(password) };
    saveAdmins(list);
  }
  return { username: u, role: "admin" };
}

// ---------- session ----------

export function setAdminSession(session: AdminSession): void {
  writeJson(ADMIN_CONFIG.sessionKey, session, "session");
}

export function clearAdminSession(): void {
  removeKey(ADMIN_CONFIG.sessionKey, "session");
}

/** A session is only valid while its account still exists (removed admins are logged out). */
export function getAdminSession(): AdminSession | null {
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
