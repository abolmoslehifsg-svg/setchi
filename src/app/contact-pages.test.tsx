// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import SupportPage from "@/app/support/page";
import CollaboratePage from "@/app/collaborate/page";
import { DEFAULT_SITE_CONTENT, SITE_CONTENT_KEY } from "@/lib/site-content";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); });
const mount = (C: () => React.ReactElement) => act(async () => { root = createRoot(host); root.render(createElement(C)); });
const save = (over: Record<string, unknown>) => localStorage.setItem(SITE_CONTENT_KEY, JSON.stringify({ ...DEFAULT_SITE_CONTENT, ...over }));
const linkTo = (p: string) => [...host.querySelectorAll("a")].find((a) => (a.getAttribute("href") ?? "").replace(/(.)\/+$/, "$1") === p);

describe("/support and /collaborate use the canonical contact settings", () => {
  it("support: Telegram link comes from the CMS value; the contact page link uses the unified name «ارتباط با ما»", async () => {
    save({ telegramUrl: "https://t.me/custom_support" });
    await mount(SupportPage);
    expect(host.querySelector<HTMLAnchorElement>("a[target=_blank]")!.getAttribute("href")).toBe("https://t.me/custom_support");
    expect(linkTo("/contact")?.textContent).toBe("ارتباط با ما");
  });
  it("support: an invalid Telegram value is not linked", async () => {
    save({ telegramUrl: "javascript:alert(1)" });
    await mount(SupportPage);
    expect(host.querySelector("a[href^=javascript]")).toBeNull();
    expect(host.querySelector("a[target=_blank]")).toBeNull();
  });
  it("collaborate: with Telegram configured the primary button is the Telegram link", async () => {
    save({ telegramUrl: "https://t.me/partners" });
    await mount(CollaboratePage);
    expect(host.querySelector<HTMLAnchorElement>("a[href='https://t.me/partners']")).not.toBeNull();
  });
  it("collaborate: without Telegram the primary button falls back to /contact with the unified label", async () => {
    save({ telegramUrl: "" });
    await mount(CollaboratePage);
    expect(host.querySelector("a[target=_blank]")).toBeNull();
    expect(linkTo("/contact")?.textContent).toBe("ارتباط با ما");
  });
});
