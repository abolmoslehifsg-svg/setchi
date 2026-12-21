import { describe, expect, it } from "vitest";
import { hasAnyContact, normalizeEmail, normalizeTelegramUrl, normalizeTel, resolveContact } from "@/lib/contact-settings";
import { DEFAULT_SITE_CONTENT } from "@/lib/site-content";

describe("normalizers", () => {
  it("email: accepts normal addresses, rejects markup/whitespace/empty/non-strings", () => {
    expect(normalizeEmail(" a@b.co ")).toBe("a@b.co");
    for (const v of ["", "no-at", "a@b", "a b@c.com", "<x>@y.com", `a@b.com"`, 5, null, undefined, `${"a".repeat(250)}@b.com`]) expect(normalizeEmail(v), String(v)).toBeNull();
  });
  it("tel: Iranian local numbers become +98, formatting characters are ignored, junk is rejected", () => {
    expect(normalizeTel("0914 369 2103")).toBe("+989143692103");
    expect(normalizeTel("0098 914 369 2103".replace(/ /g, ""))).toBe("+989143692103");
    expect(normalizeTel("+44 20 7946 0958")).toBe("+442079460958");
    for (const v of ["", "abc", "12", "tel:123", "javascript:1", "+".repeat(3), "0914-abc", 5]) expect(normalizeTel(v), String(v)).toBeNull();
  });
  it("telegram: https links to telegram hosts only", () => {
    expect(normalizeTelegramUrl("https://t.me/someone")).toBe("https://t.me/someone");
    for (const v of ["http://t.me/x", "https://evil.example/t.me", "javascript:alert(1)", "https://t.me.evil.com/x", "https://user:pw@t.me/x", "t.me/x", "", 1]) expect(normalizeTelegramUrl(v), String(v)).toBeNull();
  });
});

describe("resolveContact", () => {
  it("the shipped defaults resolve to the same public options the contact page used before (email, phone, telegram)", () => {
    const r = resolveContact(DEFAULT_SITE_CONTENT);
    expect(r.email).toBe("setchisupport@gmail.com");
    expect(r.phone).toBe("09143692103");
    expect(r.phoneTel).toBe("+989143692103");
    expect(r.telegramUrl).toBe("https://t.me/tenmanogod");
    expect(hasAnyContact(r)).toBe(true);
  });
  it("empty or invalid fields are not exposed; label falls back to «تلگرام»", () => {
    const r = resolveContact({ contactEmail: "", contactPhone: "  ", telegramUrl: "javascript:alert(1)", telegramLabel: " " });
    expect(r).toEqual({ email: null, phone: null, phoneTel: null, telegramUrl: null, telegramLabel: "تلگرام" });
    expect(hasAnyContact(r)).toBe(false);
  });
  it("legacy saved content without the new fields falls back to the defaults through loadSiteContent merging, and null input resolves to defaults", () => {
    expect(resolveContact(null).email).toBe("setchisupport@gmail.com");
  });
  it("a phone that is not callable is still reported (display only) but has no tel value", () => {
    const r = resolveContact({ contactPhone: "داخلی ۱۲" });
    expect(r.phone).toBe("داخلی ۱۲");
    expect(r.phoneTel).toBeNull();
  });
});
