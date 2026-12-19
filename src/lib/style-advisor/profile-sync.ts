/**
 * Style Advisor — account storage (Supabase): the signed-in customer's profile and optional photo, so every device sees the same data.
 *
 *  - table  style_profiles (RLS: only the owner), bucket style-photos (PRIVATE, one object per user at '<uid>/photo')
 *  - only called for real (Supabase) sessions and only after the user ticked "save to my account"
 *  - the photo is stored and shown back through a short-lived signed URL; it is never analysed
 *  - data coming back from the database is untrusted: it goes through `parseProfile`
 * See supabase/migrations/20261226_style_advisor_profiles.sql.
 */
import { getSupabase } from "@/lib/supabase/client";
import { parseProfile, validatePhotoFile, type StyleProfile } from "./profile";

export const PHOTO_BUCKET = "style-photos";
export const SIGNED_URL_SECONDS = 600;
export const photoPathOf = (userId: string) => `${userId}/photo`;

export type SyncResult<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const UNAVAILABLE = "اتصال به حساب برقرار نیست.";
const NETWORK = "ارتباط با سرور ممکن نشد؛ دوباره تلاش کن.";

export type RemoteProfile = { profile: StyleProfile | null; hasPhoto: boolean };

export async function loadRemoteProfile(userId: string): Promise<SyncResult<RemoteProfile>> {
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  try {
    const { data, error } = await sb.from("style_profiles").select("profile, photo_path").eq("user_id", userId).maybeSingle();
    if (error) return fail(NETWORK);
    if (!data) return { ok: true, value: { profile: null, hasPhoto: false } };
    const row = data as { profile: unknown; photo_path: string | null };
    return { ok: true, value: { profile: parseProfile(row.profile), hasPhoto: row.photo_path === photoPathOf(userId) } };
  } catch {
    return fail(NETWORK);
  }
}

/** Saves the profile. `photoPath` is left unchanged (the column is only written by upload/delete photo). */
export async function saveRemoteProfile(userId: string, profile: StyleProfile): Promise<SyncResult<true>> {
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  try {
    const { error } = await sb.from("style_profiles").upsert({ user_id: userId, profile }, { onConflict: "user_id" });
    return error ? fail("ذخیره در حساب ناموفق بود.") : { ok: true, value: true };
  } catch {
    return fail(NETWORK);
  }
}

export async function uploadRemotePhoto(userId: string, photo: { blob: Blob; mime: string }): Promise<SyncResult<true>> {
  const bad = validatePhotoFile({ type: photo.mime, size: photo.blob.size });
  if (bad) return fail(bad);
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  const path = photoPathOf(userId);
  try {
    const up = await sb.storage.from(PHOTO_BUCKET).upload(path, photo.blob, { contentType: photo.mime, upsert: true });
    if (up.error) return fail("آپلود عکس ناموفق بود.");
    const { error } = await sb.from("style_profiles").upsert({ user_id: userId, photo_path: path }, { onConflict: "user_id" });
    if (error) {
      await sb.storage.from(PHOTO_BUCKET).remove([path]); // do not leave a file that no row points to
      return fail("ذخیره‌ی عکس در حساب ناموفق بود.");
    }
    return { ok: true, value: true };
  } catch {
    return fail(NETWORK);
  }
}

export async function getRemotePhotoUrl(userId: string): Promise<SyncResult<string>> {
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  try {
    const { data, error } = await sb.storage.from(PHOTO_BUCKET).createSignedUrl(photoPathOf(userId), SIGNED_URL_SECONDS);
    return error || !data?.signedUrl ? fail("نمایش عکس ذخیره‌شده ممکن نشد.") : { ok: true, value: data.signedUrl };
  } catch {
    return fail(NETWORK);
  }
}

export async function deleteRemotePhoto(userId: string): Promise<SyncResult<true>> {
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  try {
    const rm = await sb.storage.from(PHOTO_BUCKET).remove([photoPathOf(userId)]);
    if (rm.error) return fail("حذف عکس ناموفق بود.");
    const { error } = await sb.from("style_profiles").update({ photo_path: null }).eq("user_id", userId);
    return error ? fail("حذف عکس ناموفق بود.") : { ok: true, value: true };
  } catch {
    return fail(NETWORK);
  }
}

/** Removes the photo file and the whole profile row from the account. */
export async function deleteRemoteAll(userId: string): Promise<SyncResult<true>> {
  const sb = getSupabase();
  if (!sb) return fail(UNAVAILABLE);
  try {
    const rm = await sb.storage.from(PHOTO_BUCKET).remove([photoPathOf(userId)]);
    if (rm.error) return fail("حذف عکس ناموفق بود؛ اطلاعات حذف نشد.");
    const { error } = await sb.from("style_profiles").delete().eq("user_id", userId);
    return error ? fail("حذف اطلاعات از حساب ناموفق بود.") : { ok: true, value: true };
  } catch {
    return fail(NETWORK);
  }
}
