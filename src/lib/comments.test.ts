// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addComment, adminDeleteComment, adminDeleteComments, cleanCommentText, COMMENTS_KEY, deleteComment, listComments, setCommentVote } from "./comments";

const add = (body = "نظر تست", over: Record<string, unknown> = {}) =>
  addComment({ targetType: "outfit", targetId: "o1", authorUsername: "ali", authorDisplayName: "علی", body, ...over });
const full = () => vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("write failures are never reported as success", () => {
  it("addComment: storage full -> ok:false, nothing stored, no update event", () => {
    const ev = vi.fn(); window.addEventListener("setchi-comments-updated", ev);
    full();
    const r = add();
    expect(r.ok).toBe(false); expect(r.error).toMatch(/ناموفق/); expect(r.comment).toBeUndefined();
    expect(ev).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(listComments("outfit", "o1")).toHaveLength(0);
  });
  it("vote / delete / admin delete / bulk delete report failure and leave the data unchanged", () => {
    const c = add().comment!; const d = add("نظر دوم").comment!;
    full();
    expect(setCommentVote(c.id, "bob", 1).ok).toBe(false);
    expect(deleteComment(c.id, "ali").ok).toBe(false);
    expect(adminDeleteComment(c.id).ok).toBe(false);
    expect(adminDeleteComments([c.id, d.id])).toBe(0);
    vi.restoreAllMocks();
    expect(listComments("outfit", "o1")).toHaveLength(2);
    expect(listComments("outfit", "o1")[0].votes).toEqual({});
  });
  it("success paths still work: add, vote toggle, author-only delete with replies, bulk delete counts real removals", () => {
    const root = add().comment!;
    const reply = add("ریپلای", { parentId: root.id }).comment!;
    expect(setCommentVote(root.id, "bob", 1).ok).toBe(true);
    expect(listComments("outfit", "o1")[0].votes).toEqual({ bob: 1 });
    expect(deleteComment(root.id, "mallory").ok).toBe(false);
    expect(adminDeleteComments([root.id, "missing"])).toBe(2); // root + its reply
    expect(listComments("outfit", "o1")).toHaveLength(0);
    expect(reply.parentId).toBe(root.id);
  });
});

describe("validation and safe content", () => {
  it("rejects too short / too long / unknown parent / reply to another target", () => {
    expect(add("a").ok).toBe(false);
    expect(add("x".repeat(1001)).ok).toBe(false);
    expect(add("سلام", { parentId: "nope" }).ok).toBe(false);
    const c = add().comment!;
    expect(add("سلام", { parentId: c.id, targetId: "other" }).ok).toBe(false);
  });
  it("markup is stored as inert text (never interpreted); control and bidi-override characters are stripped", () => {
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const r = add(`${evil}‮\u0000 hello`, { authorDisplayName: "<b>x</b>‮" });
    expect(r.ok).toBe(true);
    expect(r.comment!.body).toBe(`${evil} hello`);
    expect(r.comment!.body).not.toMatch(/[‮\u0000]/);
    expect(r.comment!.authorDisplayName).toBe("<b>x</b>");
    expect(cleanCommentText("a\r\nb‏c")).toBe("a\nbc");
  });
  it("malformed records in storage (wrong types, missing fields) are ignored instead of crashing readers", () => {
    localStorage.setItem(COMMENTS_KEY, JSON.stringify([
      null, 5, { id: "x" }, { id: "y", body: 1, targetType: "outfit", targetId: "o1", authorUsername: "a", createdAt: 1 },
      { id: "z", body: "ok", targetType: "evil", targetId: "o1", authorUsername: "a", createdAt: 1 },
      { id: "good", body: "fine", targetType: "outfit", targetId: "o1", authorUsername: "a", createdAt: 1, votes: "bad" },
    ]));
    const l = listComments("outfit", "o1");
    expect(l.map((c) => c.id)).toEqual(["good"]);
    expect(l[0].votes).toEqual({});
  });
});

describe("comment threads (original regression test, restored)", () => {
  const base = { targetType: "outfit" as const, targetId: "o1", authorUsername: "ali", authorDisplayName: "Ali" };
  it("deletes replies at every depth", () => {
    const root = addComment({ ...base, body: "root" }).comment!;
    const child = addComment({ ...base, body: "child", parentId: root.id }).comment!;
    addComment({ ...base, body: "grandchild", parentId: child.id });
    addComment({ ...base, body: "other root" });
    expect(deleteComment(root.id, "ali").ok).toBe(true);
    expect(listComments("outfit", "o1").map((c) => c.body)).toEqual(["other root"]);
  });
});
