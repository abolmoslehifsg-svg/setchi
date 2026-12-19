// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ user: null as null | { displayName: string; username: string } }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string }) => createElement("a", { href: p.href, className: p.className }, p.children as never) }));
vi.mock("@/lib/customer-auth", () => ({ useCustomerSession: () => ({ user: h.user }) }));
vi.mock("@/assets/hero-outfit.jpg", () => ({ default: { src: "/hero-outfit.jpg", width: 800, height: 1000 } }));

import { HomeHero } from "@/components/HomeHero";
import { HowItWorks } from "@/components/HowItWorks";
import { TodayStyle } from "@/components/TodayStyle";
import { DEFAULT_SITE_CONTENT } from "@/lib/site-content";

let root: Root; let el: HTMLElement;
const render = async (c: React.ReactElement) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(c); }); };
const btn = (t: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes(t)) as HTMLButtonElement;
const click = (n: Element) => act(() => { n.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
beforeEach(() => {
  localStorage.clear(); h.user = null;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("hero", () => {
  it("one dominant CTA to the wardrobe, one quiet secondary link, login for returning users, and the mechanism sentence", async () => {
    await render(createElement(HomeHero));
    const buttons = Array.from(el.querySelectorAll("a.btn"));
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute("href")).toBe("/wardrobe/");
    expect(buttons[0].className).toContain("btn-cta");
    expect(el.querySelector("a[href='#today-style']")?.className).toContain("hero-link");
    expect(el.querySelector("a[href='/auth/login/']")).not.toBeNull();
    expect(el.textContent).toContain("لباس‌های خودت را در کمد دیجیتال ثبت کن");
    expect(el.querySelector("[role=group][aria-label*='نمونه']")).not.toBeNull();
    expect(el.querySelectorAll("img[src$='.jpg']").length).toBeGreaterThanOrEqual(5); // real garment photos in the wardrobe -> outfit visual
    expect(el.textContent).not.toMatch(/[۰-۹0-9]+\s*(کاربر|مشتری|فروش)/); // no invented statistics
  });
  it("a signed-in visitor gets the welcome bar and no login prompt", async () => {
    h.user = { displayName: "علی", username: "a@b.co" };
    await render(createElement(HomeHero));
    expect(el.textContent).toContain("خوش اومدی");
    expect(el.querySelector("a[href='/auth/login/']")).toBeNull();
  });
});

describe("how it works", () => {
  it("shows the three steps in order, each with a visual, from the site content", async () => {
    await render(createElement(HowItWorks));
    const items = el.querySelectorAll("ol > li");
    expect(items).toHaveLength(3);
    DEFAULT_SITE_CONTENT.steps.forEach((s, i) => expect(items[i].textContent).toContain(s.title));
    items.forEach((li) => expect(li.querySelector("img, svg")).not.toBeNull());
    expect(DEFAULT_SITE_CONTENT.steps.map((s) => s.title).join(" ")).toMatch(/کمد دیجیتال.*ترکیب.*کمبود/);
  });
});

describe("occasion / season pills and empty states", () => {
  it("selected and unselected states are exposed (aria-pressed) and the choice is kept across steps", async () => {
    await render(createElement(TodayStyle));
    const group = el.querySelector("[role=group][aria-label='موقعیت']")!;
    expect(Array.from(group.querySelectorAll("button")).every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(Array.from(group.querySelectorAll("button")).every((b) => b.className.includes("pill"))).toBe(true);
    click(btn("کار"));
    expect(el.textContent).toContain("موقعیت: کار");
    const seasons = Array.from(el.querySelectorAll("[role=group][aria-label='فصل'] button"));
    expect(seasons.filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(1);
    click(seasons.find((b) => b.getAttribute("aria-pressed") === "false")!);
    expect(el.querySelectorAll("[role=group][aria-label='فصل'] button[aria-pressed=true]")).toHaveLength(1);
  });
  it("an empty wardrobe explains why nothing was built and offers the next action", async () => {
    await render(createElement(TodayStyle));
    click(btn("کار"));
    click(el.querySelector("input[type=checkbox]")!);
    click(btn("ببین چه بپوشم"));
    const empty = el.querySelector("[role=status]")!;
    expect(empty.textContent).toContain("حداقل دو قطعه");
    expect(empty.querySelector("a[href='/wardrobe/']")?.textContent).toContain("افزودن لباس به کمد");
    expect(empty.textContent).toContain("دیدن ترکیب‌ها از گالری");
  });
});
