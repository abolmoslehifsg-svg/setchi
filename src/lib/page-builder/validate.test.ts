import { describe, expect, it } from "vitest";
import { SECTION_DEFS, SECTION_TYPES } from "./registry-defs";
import { addSection, duplicateSection, moveSection, removeSection, renameSection, setEnabled, setProps } from "./ops";
import { migratePage, newSection, sanitizeForRender, validatePage } from "./validate";
import { PAGE_SCHEMA_VERSION, type PageContent } from "./types";

const page = (sections: unknown[], schemaVersion: unknown = 1) => ({ schemaVersion, sections });
const hero = (over: Record<string, unknown> = {}, id = "hero-1") => ({ id, type: "hero", enabled: true, props: { title: "سلام", ...over } });

describe("validatePage (strict)", () => {
  it("accepts a valid page and fills defaults", () => {
    const r = validatePage(page([hero()]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.page.sections[0].props.variant).toBe("split");
      expect(r.page.sections[0].props.background).toBe("none");
    }
  });
  it("rejects unknown section types (strict allowlist)", () => {
    const r = validatePage(page([{ id: "x", type: "script", props: {} }]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].message).toMatch(/مجاز نیست/);
  });
  it("rejects duplicate and malformed ids", () => {
    expect(validatePage(page([hero({}, "a"), hero({}, "a")])).ok).toBe(false);
    expect(validatePage(page([hero({}, "bad id!")])).ok).toBe(false);
  });
  it("rejects dangerous URLs in link and image fields", () => {
    expect(validatePage(page([hero({ ctaHref: "javascript:alert(1)" })])).ok).toBe(false);
    expect(validatePage(page([hero({ image: "javascript:alert(1)" })])).ok).toBe(false);
    expect(validatePage(page([hero({ image: "data:text/html;base64,AAA" })])).ok).toBe(false);
    expect(validatePage(page([hero({ ctaHref: "//evil.example" })])).ok).toBe(false);
    expect(validatePage(page([hero({ ctaHref: "/products/", image: "https://cdn.example/x.jpg" })])).ok).toBe(true);
  });
  it("rejects too-long text, bad select values, bad numbers and unknown props", () => {
    expect(validatePage(page([hero({ title: "x".repeat(121) })])).ok).toBe(false);
    expect(validatePage(page([hero({ variant: "fancy" })])).ok).toBe(false);
    expect(validatePage(page([{ id: "g", type: "category-grid", props: { columns: 9 } }])).ok).toBe(false);
    expect(validatePage(page([hero({ onClick: "x" })])).ok).toBe(false);
  });
  it("rejects HTML-ish markup only by never rendering it: html is not a prop and is reported", () => {
    const r = validatePage(page([{ id: "r", type: "rich-text", props: { body: "<script>alert(1)</script>", html: "<b>" } }]));
    expect(r.ok).toBe(false); // `html` is an unknown prop
  });
  it("rejects a newer schemaVersion and > 60 sections", () => {
    expect(validatePage(page([], PAGE_SCHEMA_VERSION + 1)).ok).toBe(false);
    expect(validatePage(page(Array.from({ length: 61 }, (_, i) => hero({}, `h${i}`)))).ok).toBe(false);
  });
  it("rejects non-objects", () => {
    for (const v of [null, 1, "x", [], { sections: "no" }]) expect(validatePage(v).ok).toBe(false);
  });
  it("list fields are capped and items validated", () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ title: `t${i}`, desc: "" }));
    expect(validatePage(page([{ id: "s", type: "steps", props: { items } }])).ok).toBe(false);
  });
});

describe("sanitizeForRender (lenient)", () => {
  it("skips unknown types, bad ids, duplicates and disabled sections without throwing", () => {
    const r = sanitizeForRender(page([hero({}, "a"), { id: "b", type: "weird", props: {} }, hero({}, "a"), { ...hero({}, "c"), enabled: false }, null]));
    expect(r.usable).toBe(true);
    expect(r.page.sections.map((s) => s.id)).toEqual(["a"]);
    expect(r.issues.length).toBeGreaterThanOrEqual(3);
  });
  it("invalid props fall back to defaults instead of breaking the section", () => {
    const r = sanitizeForRender(page([hero({ variant: "nope", ctaHref: "javascript:x", title: 5 })]));
    const p = r.page.sections[0].props;
    expect(p.variant).toBe("split");
    expect(p.ctaHref).toBe("");
    expect(p.title).toBe(SECTION_DEFS.hero.defaults.title);
  });
  it("unreadable documents and newer schema versions are reported unusable (caller falls back)", () => {
    expect(sanitizeForRender(null).usable).toBe(false);
    expect(sanitizeForRender({ sections: "x" }).usable).toBe(false);
    expect(sanitizeForRender(page([], 99)).usable).toBe(false);
  });
});

describe("migratePage", () => {
  it("adds schemaVersion 1 to legacy documents", () => {
    expect((migratePage({ sections: [] }) as { schemaVersion: number }).schemaVersion).toBe(1);
  });
});

describe("definitions", () => {
  it("every definition has defaults that validate", () => {
    for (const t of SECTION_TYPES) {
      const r = validatePage(page([newSection(t, [])]));
      expect(r.ok, `${t}: ${JSON.stringify(r.ok ? "" : r.issues)}`).toBe(true);
    }
  });
  it("every field of every definition has a default and a label", () => {
    for (const d of Object.values(SECTION_DEFS)) for (const f of d.fields) {
      expect(f.label).toBeTruthy();
      expect(d.defaults, `${d.type}.${f.key}`).toHaveProperty(f.key);
    }
  });
});

describe("editing operations", () => {
  const start: PageContent = { schemaVersion: 1, sections: [] };
  it("add / duplicate / move / hide / rename / remove keep ids unique and never mutate the input", () => {
    let p = addSection(start, "hero");
    p = addSection(p, "rich-text");
    p = addSection(p, "hero");
    expect(new Set(p.sections.map((s) => s.id)).size).toBe(3);
    expect(start.sections).toHaveLength(0);
    const firstId = p.sections[0].id;
    p = duplicateSection(p, firstId);
    expect(p.sections).toHaveLength(4);
    expect(new Set(p.sections.map((s) => s.id)).size).toBe(4);
    p = moveSection(p, p.sections[3].id, 0);
    expect(p.sections[0].type).toBe("hero");
    p = setEnabled(p, firstId, false);
    expect(p.sections.find((s) => s.id === firstId)?.enabled).toBe(false);
    p = renameSection(p, firstId, "هیرو اصلی");
    expect(p.sections.find((s) => s.id === firstId)?.name).toBe("هیرو اصلی");
    p = setProps(p, firstId, { title: "جدید" });
    expect(p.sections.find((s) => s.id === firstId)?.props.title).toBe("جدید");
    p = removeSection(p, firstId);
    expect(p.sections.find((s) => s.id === firstId)).toBeUndefined();
    expect(validatePage(p).ok).toBe(true);
  });
  it("duplicating deep-copies props", () => {
    let p = addSection(start, "steps");
    p = setProps(p, p.sections[0].id, { items: [{ title: "a", desc: "" }] });
    p = duplicateSection(p, p.sections[0].id);
    (p.sections[1].props.items as { title: string }[])[0].title = "changed";
    expect((p.sections[0].props.items as { title: string }[])[0].title).toBe("a");
  });
  it("unknown type cannot be added", () => {
    expect(() => addSection(start, "iframe")).toThrow();
  });
});
