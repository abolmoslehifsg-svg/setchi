/**
 * Password hashing for the local (browser-only) accounts.
 *
 * IMPORTANT: this removes plaintext passwords from storage, but a purely
 * client-side login can never be a real security boundary — anyone can edit
 * localStorage/sessionStorage. Real protection needs server-side auth
 * (Supabase Auth + RLS, see supabase/rls.sql).
 */

const ITERATIONS = 150_000;
/** Accept only sane parameters from storage: a tampered record must not be able to hang the tab. */
const MIN_ITERATIONS = 10_000;
const MAX_ITERATIONS = 1_000_000;
const PREFIX = "pbkdf2";

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("مرورگر از رمزنگاری امن پشتیبانی نمی‌کند (HTTPS لازم است).");
  const key = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}

export const isHashed = (stored: string) => stored.startsWith(`${PREFIX}$`);

export async function hashPassword(password: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `${PREFIX}$${ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Verifies against a stored hash. Legacy plaintext values (written by older
 * versions) are still accepted once so callers can upgrade them to a hash.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!password || !stored) return false;
  if (!isHashed(stored)) {
    // Legacy plaintext accounts are upgraded to a hash on their next successful login (see admin-auth / user-auth).
    // Once no plaintext accounts remain, set NEXT_PUBLIC_ALLOW_LEGACY_PLAINTEXT=false to stop accepting them at all.
    if (process.env.NEXT_PUBLIC_ALLOW_LEGACY_PLAINTEXT === "false") return false;
    const enc = new TextEncoder();
    return constantTimeEqual(enc.encode(password), enc.encode(stored));
  }
  const parts = stored.split("$");
  if (parts.length !== 4) return false;
  const [, iter, salt, hash] = parts;
  const iterations = Number(iter);
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) return false;
  try {
    const actual = await derive(password, fromB64(salt), iterations);
    return constantTimeEqual(actual, fromB64(hash));
  } catch {
    return false;
  }
}
