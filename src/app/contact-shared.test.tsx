// @vitest-environment jsdom
// Every public contact surface reads ONE source: the published shared CMS settings. Supabase is a FAKE here (mock) — this proves the
// wiring and the empty/invalid handling, not connectivity to a real project.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";

let settings: Record<string, unknown> | null = {};
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/supabase/client", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({ rpc: async () => ({ data: settings ? { revision_number: 3, content: { settings } } : null, error: null }) }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => { vi.resetModules(); localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); });

async function mountAll() {
  const [{ Footer }, { ContactMethods }, support, collab, { SiteThemeApplier }] = await Promise.all([
    import("@/components/Footer"), import("@/components/ContactMethods"), import("@/app/support/page"), import("@/app/collaborate/page"), import("@/components/SiteThemeApplier"),
  ]);
  const surfaces: [string, () => React.ReactElement][] = [
    ["footer", () => createElement(Footer)], ["contact", () => createElement(ContactMethods)],
    ["support", () => createElement(support.default)], ["collaborate", () => createElement(collab.default)],
  ];
  const nodes: Record<string, HTMLElement> = {};
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Fragment, null, createElement(SiteThemeApplier), ...surfaces.map(([k, f]) => createElement("section", { key: k, "data-s": k }, f()))));
  });
  await act(async () => { await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
  for (const [k] of surfaces) nodes[k] = host.querySelector(`[data-s=${k}]`)!;
  return nodes;
}
const hrefs = (n: HTMLElement) => [...n.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");

describe("contact settings are shared across the public pages", () => {
  it("the same published Telegram/e-mail/phone appear everywhere they are used; local browser values are ignored", async () => {
    localStorage.setItem("setchi_site_content_v2", JSON.stringify({ telegramUrl: "https://t.me/LOCAL", contactEmail: "local@example.com" }));
    settings = { footerBlurb: "متن فوتر منتشرشده", telegramUrl: "https://t.me/published_one", telegramLabel: "تلگرام منتشرشده", contactEmail: "pub@example.com", contactPhone: "+98 912 000 0000" };
    const n = await mountAll();
    expect(n.footer.textContent).toContain("متن فوتر منتشرشده"); // the Footer reads the same shared source
    for (const k of ["support", "collaborate"]) expect(hrefs(n[k]).join(" "), k).toContain("https://t.me/published_one");
    expect(hrefs(n.contact)).toContain("mailto:pub@example.com");
    await act(async () => { n.contact.querySelector("button[aria-haspopup=menu]")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(hrefs(n.contact)).toContain("https://t.me/published_one"); // the phone menu offers the same Telegram link
    expect(n.contact.textContent).toContain("+98 912 000 0000");
    expect(document.body.innerHTML).not.toContain("LOCAL");
    expect(document.body.innerHTML).not.toContain("local@example.com");
  });
  it("empty optional values are not rendered anywhere (no empty links, no private data)", async () => {
    settings = { telegramUrl: "", contactEmail: "", contactPhone: "" };
    const n = await mountAll();
    expect(hrefs(n.contact).some((h) => h.startsWith("mailto:") || h.startsWith("tel:") || h.includes("t.me"))).toBe(false);
    expect(n.contact.querySelector("[role=status]")).not.toBeNull(); // «اطلاعات تماس در حال حاضر در دسترس نیست»
    for (const k of ["support", "collaborate"]) expect(hrefs(n[k]).some((h) => h.includes("t.me")), k).toBe(false);
  });
  it("nothing published: the phone number is never shown (only explicitly configured values are public)", async () => {
    settings = null;
    const n = await mountAll();
    expect(n.contact.textContent).not.toMatch(/\d{4}\s?\d{3}\s?\d{4}/);
    expect(hrefs(n.contact).some((h) => h.startsWith("tel:"))).toBe(false);
  });
});
