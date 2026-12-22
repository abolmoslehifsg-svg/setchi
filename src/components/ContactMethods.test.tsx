// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ContactMethods } from "@/components/ContactMethods";
import { DEFAULT_SITE_CONTENT, SITE_CONTENT_KEY, SITE_CONTENT_UPDATED_EVENT, type SiteContent } from "@/lib/site-content";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); });

// v7.3: the shipped default phone is EMPTY (a number is only public once an admin configures it), so tests configure one explicitly.
const PHONE = "09143692103";
const save = (over: Partial<SiteContent>) => localStorage.setItem(SITE_CONTENT_KEY, JSON.stringify({ ...DEFAULT_SITE_CONTENT, contactPhone: PHONE, ...over }));
async function mount() {
  await act(async () => { root = createRoot(host); root.render(createElement(ContactMethods)); });
}
const trigger = () => host.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]");
const menu = () => host.querySelector("[role=menu]");
const items = () => [...host.querySelectorAll<HTMLAnchorElement>("[role=menuitem]")];
const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("ContactMethods — defaults (CMS fields at their default values)", () => {
  beforeEach(() => save({}));
  it("the shipped defaults do not publish a phone number until one is configured", async () => {
    localStorage.clear();
    await mount();
    expect(trigger()).toBeNull();
    expect(host.textContent).not.toContain(PHONE);
  });
  it("renders the email card with a mailto link and the phone trigger", async () => {
    await mount();
    const mail = host.querySelector<HTMLAnchorElement>("a[href^='mailto:']")!;
    expect(mail.getAttribute("href")).toBe("mailto:setchisupport@gmail.com");
    expect(trigger()?.textContent).toContain("09143692103");
  });
  it("the menu is closed initially with correct ARIA state", async () => {
    await mount();
    expect(menu()).toBeNull();
    expect(trigger()!.getAttribute("aria-expanded")).toBe("false");
    expect(trigger()!.getAttribute("aria-haspopup")).toBe("menu");
  });
  it("opens on click, exposing the call and Telegram options with the right destinations", async () => {
    await mount();
    await click(trigger()!);
    expect(trigger()!.getAttribute("aria-expanded")).toBe("true");
    expect(trigger()!.getAttribute("aria-controls")).toBe(menu()!.id);
    expect(menu()!.getAttribute("aria-label")).toBeTruthy();
    const [call, tg] = items();
    expect(call.getAttribute("href")).toBe("tel:+989143692103");
    expect(tg.getAttribute("href")).toBe("https://t.me/tenmanogod");
    expect(tg.getAttribute("target")).toBe("_blank");
    expect(tg.getAttribute("rel")).toContain("noopener");
  });
  it("toggles closed when the trigger is clicked again", async () => {
    await mount();
    await click(trigger()!); await click(trigger()!);
    expect(menu()).toBeNull();
  });
  it("selecting an option closes the menu", async () => {
    await mount();
    await click(trigger()!);
    // prevent jsdom navigation for the tel: link
    items()[0].addEventListener("click", (e) => e.preventDefault());
    await click(items()[0]);
    expect(menu()).toBeNull();
  });
  it("closes with Escape", async () => {
    await mount();
    await click(trigger()!);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(menu()).toBeNull();
  });
  it("other keys do not close it", async () => {
    await mount();
    await click(trigger()!);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
    expect(menu()).not.toBeNull();
  });
  it("closes after a pointer press outside, but not inside", async () => {
    await mount();
    await click(trigger()!);
    await act(async () => { menu()!.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(menu()).not.toBeNull();
    await act(async () => { document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(menu()).toBeNull();
  });
  it("is keyboard accessible: the trigger is a real focusable <button>, menu items are real links", async () => {
    await mount();
    const t = trigger()!;
    expect(t.tagName).toBe("BUTTON");
    expect(t.getAttribute("type")).toBe("button");
    expect(t.tabIndex).toBe(0);
    await click(t);
    for (const a of items()) { expect(a.tagName).toBe("A"); expect(a.tabIndex).toBeGreaterThanOrEqual(0); }
  });
  it("decorative icons are hidden from assistive technology", async () => {
    await mount();
    for (const svg of host.querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("ContactMethods — CMS-driven behaviour", () => {
  it("reflects values saved in site-content (single source of truth)", async () => {
    save({ contactEmail: "hello@example.com", contactPhone: "02112345678", telegramUrl: "https://t.me/other" });
    await mount();
    expect(host.querySelector<HTMLAnchorElement>("a[href^='mailto:']")!.getAttribute("href")).toBe("mailto:hello@example.com");
    expect(trigger()!.textContent).toContain("02112345678");
    await click(trigger()!);
    expect(items()[0].getAttribute("href")).toBe("tel:02112345678");
    expect(items()[1].getAttribute("href")).toBe("https://t.me/other");
  });
  it("updates when /admin/content saves while the page is open", async () => {
    await mount();
    save({ contactEmail: "new@example.com" });
    await act(async () => { window.dispatchEvent(new Event(SITE_CONTENT_UPDATED_EVENT)); });
    expect(host.querySelector<HTMLAnchorElement>("a[href^='mailto:']")!.getAttribute("href")).toBe("mailto:new@example.com");
  });
  it("without an email the email card is not rendered", async () => {
    save({ contactEmail: "" });
    await mount();
    expect(host.querySelector("a[href^='mailto:']")).toBeNull();
    expect(trigger()).not.toBeNull();
  });
  it("without a phone but with Telegram, shows a direct Telegram card and no menu", async () => {
    save({ contactPhone: "" });
    await mount();
    expect(trigger()).toBeNull();
    const tg = host.querySelector<HTMLAnchorElement>("a[href^='https://t.me/']")!;
    expect(tg.getAttribute("target")).toBe("_blank");
  });
  it("without Telegram, the phone menu only offers the call action", async () => {
    save({ telegramUrl: "" });
    await mount();
    await click(trigger()!);
    expect(items().map((a) => a.getAttribute("href"))).toEqual(["tel:+989143692103"]);
  });
  it("a Telegram value that is not an https Telegram link is never rendered as a link", async () => {
    save({ telegramUrl: "javascript:alert(1)", contactPhone: "" });
    await mount();
    expect(host.querySelector("a[href^='javascript']")).toBeNull();
    expect(host.querySelector("a[href^='https://t.me']")).toBeNull();
  });
  it("an uncallable phone is shown as text without a menu", async () => {
    save({ contactPhone: "داخلی ۱۲", telegramUrl: "" });
    await mount();
    expect(trigger()).toBeNull();
    expect(host.textContent).toContain("داخلی ۱۲");
  });
  it("when no contact information is available a clear status message is shown instead of an empty block", async () => {
    save({ contactEmail: "", contactPhone: "", telegramUrl: "" });
    await mount();
    expect(host.querySelector("[role=status]")?.textContent).toContain("در دسترس نیست");
    expect(host.querySelector("a")).toBeNull();
  });
  it("corrupt stored content falls back to the defaults instead of crashing", async () => {
    localStorage.setItem(SITE_CONTENT_KEY, "{not json");
    await mount();
    expect(host.querySelector("a[href^='mailto:']")).not.toBeNull();
  });
});
