/**
 * Owner account settings. Never commit a password here.
 *
 * NOTE: browser-only auth is not a security boundary (see lib/auth/password.ts).
 * Until the Supabase Auth migration, set the owner password once from the
 * browser console after deploying:
 *
 *   localStorage.setItem("setchi_owner_password_v1", JSON.stringify("YOUR_STRONG_PASSWORD"))
 *
 * It is converted to a salted hash on first login. With no password set,
 * owner login is refused.
 */
export const ADMIN_CONFIG = {
  ownerUsername: "tenmanogod",
  ownerPassword: "",
  sessionKey: "setchi_admin_session_v2",
  adminsKey: "setchi_admins_v1",
  ownerPasswordKey: "setchi_owner_password_v1",
} as const;
