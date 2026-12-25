"use client";

import { newId } from "./id";
import { emit, readList, writeJson } from "./storage";

export type CommentTargetType = "outfit" | "product";

export type CommentVote = 1 | -1;

export type StyleComment = {
  id: string;
  targetType: CommentTargetType;
  targetId: string;
  /** null = root comment */
  parentId: string | null;
  authorUsername: string;
  authorDisplayName: string;
  body: string;
  createdAt: number;
  /** username -> 1 like / -1 dislike */
  votes: Record<string, CommentVote>;
  /** Supabase mode only: aggregate counts from the database (the votes map then holds just the signed-in user's own vote). */
  likes?: number;
  dislikes?: number;
};

export const COMMENTS_KEY = "setchi_comments_v1";
const KEY = COMMENTS_KEY;
export const COMMENTS_UPDATED_EVENT = "setchi-comments-updated";

const WRITE_FAILED = "ذخیره‌ی نظر ناموفق بود (حافظه‌ی مرورگر پر است یا در دسترس نیست). هیچ تغییری اعمال نشد.";
export type CommentResult = { ok: boolean; error?: string };

/** Only well-formed records are kept; anything else in storage (hand-edited, imported, corrupted) is ignored. */
const isComment = (c: unknown): c is StyleComment => {
  const x = c as Partial<StyleComment> | null;
  return (
    !!x && typeof x === "object" &&
    typeof x.id === "string" && !!x.id &&
    (x.targetType === "outfit" || x.targetType === "product") &&
    typeof x.targetId === "string" &&
    typeof x.authorUsername === "string" &&
    typeof x.body === "string" && !!x.body &&
    typeof x.createdAt === "number"
  );
};

function readAll(): StyleComment[] {
  return readList<unknown>(KEY).filter(isComment).map((c) => ({
    ...c,
    parentId: typeof c.parentId === "string" ? c.parentId : null,
    authorDisplayName: typeof c.authorDisplayName === "string" ? c.authorDisplayName : c.authorUsername,
    votes: c.votes && typeof c.votes === "object" && !Array.isArray(c.votes) ? c.votes : {},
  }));
}

/** @returns whether the list was really persisted; views are notified only then. */
function writeAll(list: StyleComment[]): boolean {
  if (!writeJson(KEY, list)) return false;
  emit(COMMENTS_UPDATED_EVENT);
  return true;
}

/**
 * User text is stored as typed (minus control characters) and ONLY ever rendered as React text nodes, which escape
 * markup; no comment field is ever passed to dangerouslySetInnerHTML. Cleaning here also keeps invisible/bidi-control
 * characters (which can reorder text and hide content) out of storage.
 */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
export const cleanCommentText = (t: string) => t.replace(CONTROL, "").replace(/\r\n?/g, "\n").trim();

/** Removes a comment together with every reply below it (any depth). */
function withoutThread(list: StyleComment[], rootId: string): StyleComment[] {
  const doomed = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of list) {
      if (c.parentId && doomed.has(c.parentId) && !doomed.has(c.id)) {
        doomed.add(c.id);
        grew = true;
      }
    }
  }
  return list.filter((c) => !doomed.has(c.id));
}

export function listComments(
  targetType: CommentTargetType,
  targetId: string
): StyleComment[] {
  return readAll()
    .filter((c) => c.targetType === targetType && c.targetId === targetId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getCommentScore(c: StyleComment): {
  likes: number;
  dislikes: number;
  score: number;
} {
  if (typeof c.likes === "number" && typeof c.dislikes === "number") return { likes: c.likes, dislikes: c.dislikes, score: c.likes - c.dislikes };
  let likes = 0;
  let dislikes = 0;
  for (const v of Object.values(c.votes || {})) {
    if (v === 1) likes++;
    else if (v === -1) dislikes++;
  }
  return { likes, dislikes, score: likes - dislikes };
}

export function addComment(input: {
  targetType: CommentTargetType;
  targetId: string;
  parentId?: string | null;
  authorUsername: string;
  authorDisplayName: string;
  body: string;
}): { ok: boolean; error?: string; comment?: StyleComment } {
  const body = cleanCommentText(input.body);
  if (body.length < 2) return { ok: false, error: "نظر خیلی کوتاه است" };
  if (body.length > 1000) return { ok: false, error: "حداکثر ۱۰۰۰ کاراکتر" };
  if (!input.authorUsername) return { ok: false, error: "باید وارد شده باشی" };
  if (!input.targetId) return { ok: false, error: "هدف نامعتبر" };

  if (input.parentId) {
    const parent = readAll().find((c) => c.id === input.parentId);
    if (!parent) return { ok: false, error: "نظر والد پیدا نشد" };
    if (parent.targetId !== input.targetId) return { ok: false, error: "ریپلای نامعتبر" };
  }

  const comment: StyleComment = {
    id: newId("c"),
    targetType: input.targetType,
    targetId: input.targetId,
    parentId: input.parentId || null,
    authorUsername: input.authorUsername,
    authorDisplayName: cleanCommentText(input.authorDisplayName || "").slice(0, 80) || input.authorUsername,
    body,
    createdAt: Date.now(),
    votes: {},
  };

  const list = readAll();
  list.push(comment);
  if (!writeAll(list)) return { ok: false, error: WRITE_FAILED };
  return { ok: true, comment };
}

export function setCommentVote(
  commentId: string,
  username: string,
  vote: CommentVote | 0
): { ok: boolean; error?: string } {
  if (!username) return { ok: false, error: "باید وارد شده باشی" };
  const list = readAll();
  const i = list.findIndex((c) => c.id === commentId);
  if (i < 0) return { ok: false, error: "نظر پیدا نشد" };

  const votes = { ...(list[i].votes || {}) };
  if (vote === 0) {
    delete votes[username];
  } else if (votes[username] === vote) {
    delete votes[username];
  } else {
    votes[username] = vote;
  }
  list[i] = { ...list[i], votes };
  if (!writeAll(list)) return { ok: false, error: WRITE_FAILED };
  return { ok: true };
}

export function deleteComment(
  commentId: string,
  username: string
): { ok: boolean; error?: string } {
  if (!username) return { ok: false, error: "باید وارد شده باشی" };
  const list = readAll();
  const target = list.find((c) => c.id === commentId);
  if (!target) return { ok: false, error: "نظر پیدا نشد" };
  if (target.authorUsername !== username) {
    return { ok: false, error: "فقط نویسنده می‌تواند حذف کند" };
  }
  if (!writeAll(withoutThread(list, commentId))) return { ok: false, error: WRITE_FAILED };
  return { ok: true };
}

export function formatCommentTime(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "همین الان";
  if (m < 60) return `${m} دقیقه پیش`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ساعت پیش`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} روز پیش`;
  try {
    return new Date(ts).toLocaleDateString("fa-IR");
  } catch {
    return "";
  }
}

/** همه دیدگاه‌ها برای پنل ادمین */
export function listAllComments(): StyleComment[] {
  return readAll().sort((a, b) => b.createdAt - a.createdAt);
}

/** حذف توسط ادمین (بدون محدودیت نویسنده) */
export function adminDeleteComment(commentId: string): CommentResult {
  const list = readAll();
  if (!list.some((c) => c.id === commentId)) return { ok: false, error: "نظر پیدا نشد" };
  if (!writeAll(withoutThread(list, commentId))) return { ok: false, error: WRITE_FAILED };
  return { ok: true };
}

/** One write for the whole batch. @returns how many comments were really removed (0 when the write failed). */
export function adminDeleteComments(ids: string[]): number {
  let list = readAll();
  const before = list.length;
  for (const id of ids) list = withoutThread(list, id);
  const removed = before - list.length;
  if (removed === 0) return 0;
  return writeAll(list) ? removed : 0;
}

/** The key under which a signed-in user is known to the comment store: auth user id (Supabase) or demo username (local). */
export const commentIdentity = (u: { id?: string; username: string; source?: string } | null): string =>
  !u ? "" : u.source === "supabase" && u.id ? u.id : u.username;
