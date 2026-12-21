// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
import { Footer } from "@/components/Footer";
import { CMS_UPDATED, saveMenus } from "@/lib/cms/storage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); });
const mount = () => act(async () => { root = createRoot(host); root.render(createElement(Footer)); });
// next/link drops the trailing slash outside a real Next build, so compare normalised paths
const hrefs = () => [...host.querySelectorAll("a")].map((a) => (a.getAttribute("href") ?? "").replace(/(.)\/+$/, "$1"));

describe("Footer contact link", () => {
  it("always has exactly one prominent «ارتباط با ما» link to /contact/", async () => {
    await mount();
    const links = [...host.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.replace(/\/+$/, "") === "/contact");
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe("ارتباط با ما");
    expect(links[0].className).toContain("var(--cta-hover)");
    expect(links[0].className).not.toMatch(/#[0-9a-f]{6}/i);
  });
  it("a CMS footer menu item pointing to /contact is not duplicated, and every other CMS item is kept", async () => {
    saveMenus([{ id: "m", name: "f", location: "footer", items: [
      { id: "1", label: "درباره", href: "/about/", order: 1, type: "custom" },
      { id: "2", label: "تماس قدیمی", href: "/contact", order: 2, type: "custom" },
      { id: "3", label: "قوانین", href: "/terms/", order: 3, type: "custom" },
    ] }]);
    await mount();
    expect(hrefs()).toEqual(expect.arrayContaining(["/about", "/terms"]));
    expect(host.textContent).not.toContain("تماس قدیمی");
    expect(hrefs().filter((h) => h === "/contact")).toHaveLength(1);
  });
  it("is re-evaluated when the CMS menus change", async () => {
    await mount();
    saveMenus([{ id: "m", name: "f", location: "footer", items: [{ id: "1", label: "قوانین", href: "/terms/", order: 1, type: "custom" }] }]);
    await act(async () => { window.dispatchEvent(new Event(CMS_UPDATED)); });
    expect(hrefs()).toContain("/terms");
  });
});
