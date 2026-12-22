import { describe, expect, it } from "vitest";
import {
  fetchSharedSiteContent,
  pickSiteSettings,
  publishSharedSiteContent,
  sanitizePublishedSettings,
  SITE_SETTINGS_SLUG,
  validateSiteSettings,
} from "@/lib/shared-site-content";
import { DEFAULT_SITE_CONTENT } from "@/lib/site-content";

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
const client = (rpc: Rpc) => ({ rpc });

describe("validateSiteSettings", () => {
  it("accepts the shipped defaults (so a first publish of the defaults can never be refused by our own rules)", () => {
    expect(validateSiteSettings(pickSiteSettings(DEFAULT_SITE_CONTENT))).toEqual([]);
  });
  it("rejects markup, script/data links, protocol-relative links, bad contact values and colours, unknown keys", () => {
    const base = pickSiteSettings(DEFAULT_SITE_CONTENT);
    const bad: Record<string, unknown>[] = [
      { aboutBody: "<script>x</script>" }, { ctaPrimaryHref: "javascript:alert(1)" }, { heroImage: "data:image/png;base64,AA" },
      { aboutCtaHref: "//evil.example" }, { ctaSecondaryHref: "http://plain.example" }, { telegramUrl: "https://evil.example/x" },
      { contactEmail: "nope" }, { contactPhone: "abc" }, { colorPrimary: "red" }, { bodyFontId: "A B" }, { brandName: 3 }, { nope: "x" },
      { steps: "x" }, { categories: [{ id: "bad id", title: "", desc: "", image: "", href: "" }] },
    ];
    for (const b of bad) expect(validateSiteSettings({ ...base, ...b }).length, JSON.stringify(b)).toBeGreaterThan(0);
  });
  it("allows empty optional contact values", () => {
    expect(validateSiteSettings({ contactEmail: "", contactPhone: "", telegramUrl: "" })).toEqual([]);
  });
});

describe("sanitizePublishedSettings (defensive read)", () => {
  it("keeps valid fields, drops invalid ones individually, ignores unknown keys", () => {
    const out = sanitizePublishedSettings({ footerTagline: "ok", contactPhone: "garbage", ctaPrimaryHref: "javascript:1", evil: "x", steps: [{ num: "1", title: "t", desc: "d" }], categories: [{ id: "bad id" }] });
    expect(out).toEqual({ footerTagline: "ok", steps: [{ num: "1", title: "t", desc: "d" }] });
  });
  it("non-objects give nothing", () => {
    for (const v of [null, undefined, "x", 3, []]) expect(sanitizePublishedSettings(v)).toEqual({});
  });
});

describe("fetchSharedSiteContent", () => {
  it("ok: returns sanitised settings and the revision, reading the site-settings slug", async () => {
    let called: unknown;
    const r = await fetchSharedSiteContent(client(async (fn, args) => { called = [fn, args]; return { data: { revision_number: 7, content: { settings: { footerTagline: "hi" } } }, error: null }; }));
    expect(called).toEqual(["cms_get_published", { p_slug: SITE_SETTINGS_SLUG }]);
    expect(r).toEqual({ status: "ok", settings: { footerTagline: "hi" }, revision: 7 });
  });
  it("empty: nothing published yet", async () => {
    expect((await fetchSharedSiteContent(client(async () => ({ data: null, error: null })))).status).toBe("empty");
    expect((await fetchSharedSiteContent(client(async () => ({ data: { content: { sections: [] } }, error: null })))).status).toBe("empty");
  });
  it("unavailable: RPC error or network failure is reported, never turned into content", async () => {
    expect((await fetchSharedSiteContent(client(async () => ({ data: null, error: { code: "42883", message: "function does not exist" } })))).status).toBe("unavailable");
    expect((await fetchSharedSiteContent(client(async () => { throw new Error("offline"); }))).status).toBe("unavailable");
  });
});

describe("publishSharedSiteContent", () => {
  it("sends only known settings plus the expected revision and returns the confirmed revision", async () => {
    let args: Record<string, unknown> | undefined;
    const r = await publishSharedSiteContent(client(async (_f, a) => { args = a; return { data: { revision_number: 5 }, error: null }; }), DEFAULT_SITE_CONTENT, 4);
    expect(r).toEqual({ ok: true, data: { revision_number: 5 } });
    expect(args!.p_expected_revision).toBe(4);
    expect(Object.keys(args!.p_settings as object).sort()).toEqual(Object.keys(pickSiteSettings(DEFAULT_SITE_CONTENT)).sort());
  });
  it("invalid content is refused locally and the database is never called", async () => {
    let calls = 0;
    const r = await publishSharedSiteContent(client(async () => { calls++; return { data: { revision_number: 1 }, error: null }; }), { ...DEFAULT_SITE_CONTENT, contactEmail: "bad" }, 0);
    expect(r.ok).toBe(false);
    expect(calls).toBe(0);
  });
  it("maps denied / conflict / network failures to failures (never a fake success)", async () => {
    const denied = await publishSharedSiteContent(client(async () => ({ data: null, error: { code: "42501", message: "not allowed" } })), DEFAULT_SITE_CONTENT, 0);
    expect(denied).toMatchObject({ ok: false, error: { kind: "denied" } });
    const conflict = await publishSharedSiteContent(client(async () => ({ data: null, error: { code: "40001", message: "edit conflict" } })), DEFAULT_SITE_CONTENT, 0);
    expect(conflict).toMatchObject({ ok: false, error: { kind: "conflict" } });
    const net = await publishSharedSiteContent(client(async () => { throw new Error("x"); }), DEFAULT_SITE_CONTENT, 0);
    expect(net).toMatchObject({ ok: false, error: { kind: "network" } });
  });
  it("a success response without a revision number is not trusted", async () => {
    expect((await publishSharedSiteContent(client(async () => ({ data: {}, error: null })), DEFAULT_SITE_CONTENT, 0)).ok).toBe(false);
  });
});
