// @vitest-environment jsdom
// Shared-content store with a FAKE Supabase client (mock). Proves the app's behaviour against the contract; it does not prove
// connectivity to a real Supabase project.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type RpcResult = { data: unknown; error: { code?: string; message: string } | null };
let rpc: (fn: string, args?: Record<string, unknown>) => Promise<RpcResult>;
let configured = true;

async function load() {
  vi.resetModules();
  vi.doMock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => configured, getSupabase: () => (configured ? { rpc: (f: string, a?: Record<string, unknown>) => rpc(f, a) } : null) }));
  return import("@/lib/site-content");
}
const published = (settings: Record<string, unknown>, revision = 1): RpcResult => ({ data: { revision_number: revision, content: { settings } }, error: null });

beforeEach(() => { localStorage.clear(); configured = true; });
afterEach(() => { vi.doMock("@/lib/supabase/client", () => ({})); });

describe("shared mode (Supabase configured)", () => {
  it("serves code defaults until the published content is loaded, then the published values", async () => {
    rpc = async () => published({ footerTagline: "از سرور", contactEmail: "pub@example.com" });
    const m = await load();
    expect(m.loadSiteContent().footerTagline).toBe(m.DEFAULT_SITE_CONTENT.footerTagline);
    await m.refreshSharedSiteContent();
    expect(m.getSharedContentState()).toMatchObject({ status: "ready", revision: 1 });
    expect(m.loadSiteContent().footerTagline).toBe("از سرور");
    expect(m.loadSiteContent().contactEmail).toBe("pub@example.com");
    expect(m.loadSiteContent().brandName).toBe(m.DEFAULT_SITE_CONTENT.brandName); // unspecified keys keep their defaults
  });
  it("ignores browser localStorage entirely: another browser's local edits never reach the page", async () => {
    localStorage.setItem("setchi_site_content_v2", JSON.stringify({ footerTagline: "LOCAL-ONLY", contactPhone: "09120000000" }));
    rpc = async () => ({ data: null, error: null });
    const m = await load();
    await m.refreshSharedSiteContent();
    expect(m.getSharedContentState().status).toBe("empty");
    expect(m.loadSiteContent().footerTagline).toBe(m.DEFAULT_SITE_CONTENT.footerTagline);
    expect(m.loadSiteContent().contactPhone).toBe("");
  });
  it("two visitors (two module instances, different localStorage) see identical content", async () => {
    rpc = async () => published({ heroTitleHighlight: "همه یکسان" });
    const a = await load(); await a.refreshSharedSiteContent(); const ca = a.loadSiteContent();
    localStorage.setItem("setchi_site_content_v2", JSON.stringify({ heroTitleHighlight: "other" }));
    const b = await load(); await b.refreshSharedSiteContent();
    expect(b.loadSiteContent()).toEqual(ca);
  });
  it("an unreadable backend is reported as unavailable and defaults stay", async () => {
    rpc = async () => { throw new Error("offline"); };
    const m = await load();
    await m.refreshSharedSiteContent();
    expect(m.getSharedContentState().status).toBe("unavailable");
    expect(m.loadSiteContent()).toEqual(m.DEFAULT_SITE_CONTENT);
  });
  it("a corrupt published field is dropped, the rest is used", async () => {
    rpc = async () => published({ footerTagline: "ok", ctaPrimaryHref: "javascript:alert(1)" });
    const m = await load();
    await m.refreshSharedSiteContent();
    expect(m.loadSiteContent().footerTagline).toBe("ok");
    expect(m.loadSiteContent().ctaPrimaryHref).toBe(m.DEFAULT_SITE_CONTENT.ctaPrimaryHref);
  });
  it("publish success re-reads what the database really holds; failure applies nothing", async () => {
    let stored: Record<string, unknown> = { footerTagline: "v1" }; let rev = 1;
    rpc = async (fn, args) => {
      if (fn === "cms_get_published") return published(stored, rev);
      if (args!.p_expected_revision !== rev) return { data: null, error: { code: "40001", message: "conflict" } };
      stored = args!.p_settings as Record<string, unknown>; rev += 1; return { data: { revision_number: rev }, error: null };
    };
    const m = await load();
    await m.refreshSharedSiteContent();
    const ok = await m.publishSiteContent({ ...m.loadSiteContent(), footerTagline: "v2" });
    expect(ok).toEqual({ ok: true, data: { revision_number: 2 } });
    expect(m.loadSiteContent().footerTagline).toBe("v2");
    rpc = async (fn) => fn === "cms_get_published" ? published(stored, rev) : { data: null, error: { code: "42501", message: "not allowed" } };
    const denied = await m.publishSiteContent({ ...m.loadSiteContent(), footerTagline: "v3" });
    expect(denied).toMatchObject({ ok: false, error: { kind: "denied" } });
    expect(m.loadSiteContent().footerTagline).toBe("v2"); // nothing pretended to be published
  });
});

describe("local-only mode (documented development mode, Supabase not configured)", () => {
  it("still uses localStorage and never calls the network", async () => {
    configured = false;
    const spy = vi.fn(); rpc = async (...a) => { spy(...a); return { data: null, error: null }; };
    const m = await load();
    localStorage.setItem("setchi_site_content_v2", JSON.stringify({ footerTagline: "local" }));
    await m.refreshSharedSiteContent();
    expect(m.loadSiteContent().footerTagline).toBe("local");
    expect(spy).not.toHaveBeenCalled();
    expect(m.isSharedContentMode()).toBe(false);
  });
});
