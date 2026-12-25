// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE client (mock): argument shapes, failure mapping, and that nothing is stored locally.
const h = vi.hoisted(() => {
  const s = { inserted: [] as Record<string, unknown>[], err: null as null | { code?: string; message: string }, deleted: [{ id: "c1" }] as { id: string }[], votes: [] as unknown[] };
  const rows = [{ id: "c1", target_type: "outfit", target_id: "o1", parent_id: null, user_id: "u1", author_name: "سارا", body: "عالی", created_at: "2026-01-01T00:00:00Z" }];
  const client = {
    rpc: async () => ({ data: [{ comment_id: "c1", likes: 3, dislikes: 1 }], error: null }),
    from: (t: string) => ({
      select: () => ({
        eq: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: rows, error: null }) }) }) , ...( t === "style_comment_votes" ? {} : {}) }),
        order: () => ({ limit: async () => ({ data: rows, error: null }) }),
      }),
      insert: async (v: Record<string, unknown>) => { if (s.err) return { error: s.err }; s.inserted.push(v); return { error: null }; },
      upsert: async (v: unknown) => { s.votes.push(v); return { error: s.err }; },
      delete: () => ({ eq: () => Object.assign(Promise.resolve({ error: s.err }), { eq: async () => ({ error: s.err }), select: async () => ({ data: s.err ? null : s.deleted, error: s.err }) }) }),
    }),
  };
  return { s, client };
});
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => h.client }));

import { addCommentRemote, deleteCommentRemote, listAllCommentsRemote, voteRemote } from "./comments-remote";

beforeEach(() => { localStorage.clear(); h.s.inserted = []; h.s.err = null; h.s.deleted = [{ id: "c1" }]; h.s.votes = []; });

describe("comments-remote (mock client)", () => {
  it("inserts a cleaned comment with the signed-in user id and writes nothing to localStorage", async () => {
    const r = await addCommentRemote({ targetType: "outfit", targetId: "o1", userId: "u1", authorName: "سارا", body: "  سلام\u202E خوب  " });
    expect(r.ok).toBe(true);
    expect(h.s.inserted[0]).toMatchObject({ user_id: "u1", target_id: "o1", parent_id: null, body: "سلام خوب" });
    expect(localStorage.length).toBe(0);
  });
  it("rejects invalid input before any request", async () => {
    expect((await addCommentRemote({ targetType: "outfit", targetId: "o1", userId: "u1", authorName: "x", body: "a" })).ok).toBe(false);
    expect((await addCommentRemote({ targetType: "outfit", targetId: "o1", userId: "", authorName: "x", body: "سلام" })).ok).toBe(false);
    expect(h.s.inserted).toEqual([]);
  });
  it("database refusal is reported, not hidden", async () => {
    h.s.err = { code: "42501", message: "row-level security" };
    expect((await addCommentRemote({ targetType: "outfit", targetId: "o1", userId: "u1", authorName: "x", body: "سلام" })).ok).toBe(false);
    expect((await voteRemote("c1", "u1", 1, undefined)).ok).toBe(false);
    expect((await deleteCommentRemote("c1")).ok).toBe(false);
  });
  it("delete fails when no row was removed", async () => {
    h.s.deleted = [];
    expect((await deleteCommentRemote("c1")).ok).toBe(false);
  });
  it("vote upserts; repeating the same vote removes it", async () => {
    expect((await voteRemote("c1", "u1", 1, undefined)).ok).toBe(true);
    expect(h.s.votes[0]).toMatchObject({ comment_id: "c1", user_id: "u1", vote: 1 });
    expect((await voteRemote("c1", "u1", 1, 1)).ok).toBe(true);
    expect(h.s.votes.length).toBe(1);
  });
  it("admin list maps rows", async () => {
    const r = await listAllCommentsRemote();
    expect(r.ok && r.data[0]).toMatchObject({ id: "c1", authorDisplayName: "سارا", body: "عالی" });
  });
});
