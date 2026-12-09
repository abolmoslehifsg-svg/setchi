/**
 * مالک اصلی — رمز را هرگز در مخزن نگذارید.
 * برای GitHub Pages احراز هویت واقعی امن نیست؛ به Supabase Auth مهاجرت کنید.
 * تا قبل از مهاجرت، یک‌بار در کنسول مرورگر بعد از دیپلوی:
 * localStorage.setItem("setchi_owner_password_v1", JSON.stringify("YOUR_STRONG_PASSWORD"))
 */
export const ADMIN_CONFIG = {
  ownerUsername: "tenmanogod",
  /** خالی؛ فقط از localStorage یا مهاجرت به سرور */
  ownerPassword: "",
  sessionKey: "setchi_admin_session_v2",
  adminsKey: "setchi_admins_v1",
  ownerPasswordKey: "setchi_owner_password_v1",
} as const;
