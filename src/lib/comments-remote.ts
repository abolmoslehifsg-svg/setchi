"use client";

import { cleanCommentText, type CommentTargetType, type CommentVote, type StyleComment } from "./comments";
import { getSupabase } from "./supabase/client";

/**
 * Comments in Supabase (tables style_comments / style_comment_votes, RPC comment_vote_counts).
 * Every function returns the database's confirmed answer or a failure; nothing is cached in localStorage and no
 * success is reported before the database answered. Authorization (own rows, not banned, admin delete) is RLS.
 */
export type RemoteResult<T> = { ok: true; data: T } | { ok: false; error: string };

type Row = { id: string; target_type: CommentTargetType; target_id: string; parent_id: string | null; user_id: string; author_name: string; body: string; created_at: string };
type DbErr = { message?: string; code?: string } | null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (): any => {
  try {
    return getSupabase();
  } catch {
    return null;
  }
};

const NO_DB = "اتصال به Supabase پیکربندی نشده است.";
const msg = (e: DbErr, fallback: string) => {
  const m = (e?.message || "").toLowerCase();
  if (e?.code === "42501" || m.includes("row-level security") || m.includes("permission denied")) return "اجازه‌ی این کار را نداری (وارد شو یا حساب محدود شده است).";
  if (e?.code === "23514") return "متن نظر معتبر نیست (۲ تا ۱۰۰۰ کاراکتر).";
  return fallback;
};

const toComment = (r: Row, likes: number, dislikes: number, me: string | null, mine: CommentVote | undefined): StyleComment => ({
  id: r.id,
  targetType: r.target_type,
  targetId: r.target_id,
  parentId: r.parent_id,
  authorUsername: r.user_id, // remote identity = auth user id (matched against CustomerSession.id)
  authorDisplayName: r.author_name,
  body: r.body,
  createdAt: Date.parse(r.created_at) || 0,
  votes: me && mine ? { [me]: mine } : {},
  likes,
  dislikes,
});

const COLS = "id,target_type,target_id,parent_id,user_id,author_name,body,created_at";

export async function fetchComments(targetType: CommentTargetType, targetId: string, meId: string | null): Promise<RemoteResult<StyleComment[]>> {
  const c = db();
  if (!c) return { ok: false, error: NO_DB };
  try {
    const rows = await c.from("style_comments").select(COLS).eq("target_type", targetType).eq("target_id", targetId).order("created_at", { ascending: true }).limit(500);
    if (rows.error) return { ok: false, error: "بارگذاری نظرها انجام نشد." };
    const counts = await c.rpc("comment_vote_counts", { p_target_type: targetType, p_target_id: targetId });
    if (counts.error) return { ok: false, error: "بارگذاری رأی‌ها انجام نشد." };
    const byId = new Map<string, { likes: number; dislikes: number }>();
    for (const x of (counts.data || []) as { comment_id: string; likes: number; dislikes: number }[]) byId.set(x.comment_id, { likes: x.likes, dislikes: x.dislikes });
    const mine = new Map<string, CommentVote>();
    if (meId) {
      const v = await c.from("style_comment_votes").select("comment_id,vote").eq("user_id", meId);
      if (v.error) return { ok: false, error: "بارگذاری رأی‌های شما انجام نشد." };
      for (const x of (v.data || []) as { comment_id: string; vote: number }[]) mine.set(x.comment_id, x.vote === 1 ? 1 : -1);
    }
    return {
      ok: true,
      data: ((rows.data || []) as Row[]).map((r) => toComment(r, byId.get(r.id)?.likes ?? 0, byId.get(r.id)?.dislikes ?? 0, meId, mine.get(r.id))),
    };
  } catch {
    return { ok: false, error: "بارگذاری نظرها انجام نشد." };
  }
}

export async function addCommentRemote(input: { targetType: CommentTargetType; targetId: string; parentId?: string | null; userId: string; authorName: string; body: string }): Promise<RemoteResult<null>> {
  const body = cleanCommentText(input.body);
  if (body.length < 2) return { ok: false, error: "نظر خیلی کوتاه است" };
  if (body.length > 1000) return { ok: false, error: "حداکثر ۱۰۰۰ کاراکتر" };
  if (!input.userId) return { ok: false, error: "باید وارد شده باشی" };
  const c = db();
  if (!c) return { ok: false, error: NO_DB };
  try {
    const { error } = await c.from("style_comments").insert({
      target_type: input.targetType,
      target_id: input.targetId,
      parent_id: input.parentId || null,
      user_id: input.userId,
      author_name: cleanCommentText(input.authorName || "").slice(0, 80) || "کاربر",
      body,
    });
    if (error) return { ok: false, error: msg(error, "ثبت نظر انجام نشد.") };
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: "ثبت نظر انجام نشد." };
  }
}

/** Toggle semantics like the local version: same vote again removes it. */
export async function voteRemote(commentId: string, userId: string, vote: CommentVote, current: CommentVote | undefined): Promise<RemoteResult<null>> {
  if (!userId) return { ok: false, error: "باید وارد شده باشی" };
  const c = db();
  if (!c) return { ok: false, error: NO_DB };
  try {
    const res =
      current === vote
        ? await c.from("style_comment_votes").delete().eq("comment_id", commentId).eq("user_id", userId)
        : await c.from("style_comment_votes").upsert({ comment_id: commentId, user_id: userId, vote }, { onConflict: "comment_id,user_id" });
    if (res.error) return { ok: false, error: msg(res.error, "ثبت رأی ناموفق بود") };
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: "ثبت رأی ناموفق بود" };
  }
}

/** Own comment (RLS) or any comment for admins. Fails when nothing was deleted. */
export async function deleteCommentRemote(commentId: string): Promise<RemoteResult<null>> {
  const c = db();
  if (!c) return { ok: false, error: NO_DB };
  try {
    const { data, error } = await c.from("style_comments").delete().eq("id", commentId).select("id");
    if (error) return { ok: false, error: msg(error, "حذف ناموفق بود") };
    if (!Array.isArray(data) || data.length === 0) return { ok: false, error: "حذف انجام نشد (نظر پیدا نشد یا اجازه نداری)." };
    return { ok: true, data: null };
  } catch {
    return { ok: false, error: "حذف ناموفق بود" };
  }
}

/** Admin moderation list (newest first). */
export async function listAllCommentsRemote(limit = 200): Promise<RemoteResult<StyleComment[]>> {
  const c = db();
  if (!c) return { ok: false, error: NO_DB };
  try {
    const { data, error } = await c.from("style_comments").select(COLS).order("created_at", { ascending: false }).limit(limit);
    if (error) return { ok: false, error: "بارگذاری دیدگاه‌ها انجام نشد." };
    return { ok: true, data: ((data || []) as Row[]).map((r) => toComment(r, 0, 0, null, undefined)) };
  } catch {
    return { ok: false, error: "بارگذاری دیدگاه‌ها انجام نشد." };
  }
}
