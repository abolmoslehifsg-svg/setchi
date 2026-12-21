import { describe, expect, it } from "vitest";
import { archivePage, createPage, fetchPublishedPage, mapCmsError, publishPage, restoreRevision, saveDraft, updatePageMeta, type CmsClient } from "./client";

function fake(result: { data?: unknown; error?: { code?: string; message: string } | null } | "throw") {
  const calls: { fn: string; args?: Record<string, unknown> }[] = [];
  const c: CmsClient = { rpc: (fn, args) => { calls.push({ fn, args }); if (result === "throw") throw new Error("offline"); return Promise.resolve({ data: result.data ?? null, error: result.error ?? null }); } };
  return { c, calls };
}
const content = { schemaVersion: 1, sections: [] };

describe("cms client", () => {
  it("uses the exact RPC names and parameter names of the database functions", async () => {
    const { c, calls } = fake({ data: "x" });
    await fetchPublishedPage(c, "about");
    await createPage(c, "about", "About");
    await saveDraft(c, "p", content, 3);
    await publishPage(c, "p", 4);
    await restoreRevision(c, "p", "r", true);
    await updatePageMeta(c, "p", { title: "t", seoTitle: "s", seoDescription: "d", ogImage: "/x.png" });
    await archivePage(c, "p", true);
    expect(calls.map((x) => x.fn)).toEqual(["cms_get_published", "cms_create_page", "cms_save_draft", "cms_publish", "cms_restore_revision", "cms_update_page_meta", "cms_archive_page"]);
    expect(calls[2].args).toEqual({ p_page_id: "p", p_content: content, p_expected_version: 3 });
    expect(calls[3].args).toEqual({ p_page_id: "p", p_expected_version: 4 });
    expect(calls[4].args).toEqual({ p_page_id: "p", p_revision_id: "r", p_publish: true });
    expect(Object.keys(calls[5].args!)).toEqual(["p_page_id", "p_title", "p_seo_title", "p_seo_description", "p_og_image"]);
  });
  it("maps database errors to stable kinds", () => {
    expect(mapCmsError({ code: "40001", message: "edit conflict" }).kind).toBe("conflict");
    expect(mapCmsError({ code: "42501", message: "not allowed" }).kind).toBe("denied");
    expect(mapCmsError({ code: "22023", message: "bad" }).kind).toBe("invalid");
    expect(mapCmsError({ code: "P0002", message: "x" }).kind).toBe("not_found");
    expect(mapCmsError({ message: "boom" }).kind).toBe("unknown");
  });
  it("returns an error result (never throws) on RPC errors and network failures", async () => {
    const r1 = await saveDraft(fake({ error: { code: "40001", message: "c" } }).c, "p", content, 1);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error.kind).toBe("conflict");
    const r2 = await publishPage(fake("throw").c, "p", 1);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error.kind).toBe("network");
  });
});
