// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { addComment, deleteComment, listComments } from "./comments";

const base = { targetType: "outfit" as const, targetId: "o1", authorUsername: "ali", authorDisplayName: "Ali" };

describe("comment threads", () => {
  beforeEach(() => localStorage.clear());

  it("deletes replies at every depth", () => {
    const root = addComment({ ...base, body: "root" }).comment!;
    const child = addComment({ ...base, body: "child", parentId: root.id }).comment!;
    addComment({ ...base, body: "grandchild", parentId: child.id });
    addComment({ ...base, body: "other root" });
    expect(deleteComment(root.id, "ali").ok).toBe(true);
    expect(listComments("outfit", "o1").map((c) => c.body)).toEqual(["other root"]);
  });
});
