import { describe, expect, it } from "vitest";
import { buildSellerPayload, emptyForm, parseWhole, validateSellerForm, variantsFromRows, type SellerForm } from "./model";

const ok = (): SellerForm => ({
  ...emptyForm(),
  titleFa: "پیراهن کتان",
  categorySlug: "shirt",
  variants: [{ size: "M", color: "سفید", sku: "", priceToman: "۱٬۲۰۰٬۰۰۰", compareToman: "", quantity: "5", active: true }],
  images: [{ kind: "existing", url: "https://x/y.jpg", storagePath: "sellers/s/y.jpg" }],
});

describe("parseWhole", () => {
  it("reads Persian digits and separators", () => expect(parseWhole("۱٬۲۰۰")).toBe(1200));
  it("rejects decimals, negatives, empty, text", () => {
    for (const t of ["1.5", "-1", "", "abc", "1e3"]) expect(parseWhole(t)).toBeNull();
  });
});

describe("validateSellerForm", () => {
  it("accepts a valid form for submit", () => expect(validateSellerForm(ok(), true)).toBeNull());
  it("draft needs no category/images", () => {
    const f = { ...ok(), categorySlug: "", images: [] };
    expect(validateSellerForm(f, false)).toBeNull();
    expect(validateSellerForm(f, true)).not.toBeNull();
  });
  it("rejects bad price, compare below price, duplicate variants, reserved underflow", () => {
    const base = ok();
    expect(validateSellerForm({ ...base, variants: [{ ...base.variants[0], priceToman: "0" }] }, false)).toMatch(/قیمت/);
    expect(validateSellerForm({ ...base, variants: [{ ...base.variants[0], compareToman: "1" }] }, false)).toMatch(/قبل از تخفیف/);
    expect(validateSellerForm({ ...base, variants: [base.variants[0], { ...base.variants[0] }] }, false)).toMatch(/تکراری/);
    expect(validateSellerForm({ ...base, variants: [{ ...base.variants[0], quantity: "1", reserved: 3 }] }, false)).toMatch(/رزرو/);
  });
  it("submit requires an active variant", () => {
    const f = ok();
    expect(validateSellerForm({ ...f, variants: [{ ...f.variants[0], active: false }] }, true)).toMatch(/فعال/);
  });
  it("rejects oversized or wrong-type new images", () => {
    const f = ok();
    expect(validateSellerForm({ ...f, images: [{ kind: "new", blob: new Blob([new Uint8Array(3 * 1024 * 1024)]), mime: "image/jpeg", preview: "" }] }, false)).toMatch(/مگابایت/);
    expect(validateSellerForm({ ...f, images: [{ kind: "new", blob: new Blob(["x"]), mime: "image/gif", preview: "" }] }, false)).toMatch(/JPG/);
  });
});

describe("buildSellerPayload", () => {
  it("converts toman to IRR and carries no seller/status/commission fields", () => {
    const p = buildSellerPayload(ok(), [], true);
    expect(p.variants[0].price_irr).toBe(12_000_000);
    expect(p.submit).toBe(true);
    expect(Object.keys(p).sort()).toEqual(["category_slug", "description_fa", "images", "submit", "title_fa", "variants"]);
  });
  it("round-trips through variantsFromRows", () => {
    const p = buildSellerPayload(ok(), [], false);
    const back = variantsFromRows(p.variants.map((v) => ({ ...v, sku: v.sku ?? "", reserved: 0, is_active: v.is_active })));
    expect(back[0].priceToman).toBe("1200000");
  });
});
