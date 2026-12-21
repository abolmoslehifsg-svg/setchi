// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { PageRenderer } from "@/components/page-builder/PageRenderer";
import { SECTION_COMPONENTS } from "@/components/page-builder/registry";
import { SECTION_TYPES } from "@/lib/page-builder/registry-defs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

async function render(content: unknown, extra: Record<string, unknown> = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  await act(async () => { createRoot(el).render(createElement(PageRenderer, { content, ...extra })); });
  return el;
}
const sec = (id: string, type: string, props: Record<string, unknown> = {}, enabled = true) => ({ id, type, enabled, props });

describe("registry", () => {
  it("every definition has a component and vice versa", () => {
    expect(Object.keys(SECTION_COMPONENTS).sort()).toEqual([...SECTION_TYPES].sort());
  });
});

describe("PageRenderer", () => {
  it("renders registered sections in order", async () => {
    const el = await render({ schemaVersion: 1, sections: [sec("a", "hero", { title: "اول" }), sec("b", "rich-text", { title: "دوم", body: "متن" })] });
    const ids = [...el.querySelectorAll("[data-section-id]")].map((n) => n.getAttribute("data-section-id"));
    expect(ids).toEqual(["a", "b"]);
    expect(el.textContent).toContain("اول");
  });
  it("skips unknown types and disabled sections without crashing the page", async () => {
    const el = await render({ schemaVersion: 1, sections: [sec("a", "malware"), sec("b", "hero", { title: "پنهان" }, false), sec("c", "hero", { title: "نمایان" })] });
    expect(el.textContent).toContain("نمایان");
    expect(el.textContent).not.toContain("پنهان");
    expect(el.querySelectorAll("[data-section-id]")).toHaveLength(1);
  });
  it("renders nothing for an unreadable document", async () => {
    expect((await render({ sections: "bad" })).innerHTML).toBe("");
  });
  it("never renders markup from content as HTML and neutralises dangerous links", async () => {
    const el = await render({ schemaVersion: 1, sections: [sec("a", "rich-text", { body: "<img src=x onerror=alert(1)>" }), sec("b", "hero", { title: "t", ctaLabel: "برو", ctaHref: "javascript:alert(1)" })] });
    expect(el.querySelector("img[onerror]")).toBeNull();
    expect(el.textContent).toContain("<img src=x");
    expect(el.querySelector('a[href^="javascript"]')).toBeNull();
  });
  it("applies responsive visibility and background tokens, not free CSS", async () => {
    const el = await render({ schemaVersion: 1, sections: [sec("a", "cta-banner", { title: "x", visibility: "mobile", background: "primary" })] });
    const s = el.querySelector("[data-section-id=a]")!;
    expect(s.className).toContain("md:hidden");
    expect(s.className).toContain("bg-[var(--primary)]");
  });
  it("isolates a throwing section: the others still render", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const original = SECTION_COMPONENTS["rich-text"];
    SECTION_COMPONENTS["rich-text"] = () => { throw new Error("boom"); };
    try {
      const el = await render({ schemaVersion: 1, sections: [sec("a", "rich-text"), sec("b", "hero", { title: "سالم" })] });
      expect(el.textContent).toContain("سالم");
    } finally { SECTION_COMPONENTS["rich-text"] = original; }
  });
  it("marks the selected section for the editor", async () => {
    const el = await render({ schemaVersion: 1, sections: [sec("a", "hero", { title: "x" })] }, { selectedId: "a" });
    expect(el.querySelector("[data-selected=true]")).not.toBeNull();
  });
});
