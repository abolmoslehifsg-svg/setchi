// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_COLOR, NO_SIZE, resolveVariant, variantLabelFa } from "./variants";
import { saveLocalOrder, setPendingOrder, type LocalOrderRecord } from "./order";

const customer = { name: "a", phone: "09120000000", address: "تهران، خیابان آزادی", note: "" };
const order: LocalOrderRecord = {
  code: "T-1", at: 1, customer, lines: [], total: 0, channel: "copy", status: "prepared",
};

describe("resolveVariant", () => {
  it("lets accessories without sizes/colors be ordered", () => {
    expect(resolveVariant({ sizes: [], colors: [] }, "", "")).toEqual({ size: NO_SIZE, color: NO_COLOR });
    expect(resolveVariant({ sizes: undefined, colors: undefined }, undefined, undefined)).toEqual({ size: NO_SIZE, color: NO_COLOR });
  });
  it("still requires a choice when the product has options", () => {
    expect(resolveVariant({ sizes: ["M"], colors: ["Black"] }, "", "Black")).toBeNull();
    expect(resolveVariant({ sizes: ["M"], colors: ["Black"] }, "M", "")).toBeNull();
    expect(resolveVariant({ sizes: ["M"], colors: ["Black"] }, "M", "Black")).toEqual({ size: "M", color: "Black" });
  });
  it("requires only the dimension that exists", () => {
    expect(resolveVariant({ sizes: [], colors: ["Red"] }, "", "")).toBeNull();
    expect(resolveVariant({ sizes: [], colors: ["Red"] }, "", "Red")).toEqual({ size: NO_SIZE, color: "Red" });
  });
  it("hides placeholders in labels", () => {
    expect(variantLabelFa(NO_SIZE, NO_COLOR)).toBe("");
    expect(variantLabelFa("M", NO_COLOR)).toBe("سایز M");
    expect(variantLabelFa("M", "Black")).toBe("سایز M · رنگ Black");
  });
});

describe("order storage results", () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  it("report success when storage works", () => {
    expect(saveLocalOrder(order)).toBe(true);
    expect(setPendingOrder({ code: "T-1", message: "m", channel: "copy", customer, at: Date.now() })).toBe(true);
  });
  it("report failure when storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(saveLocalOrder(order)).toBe(false);
    expect(setPendingOrder({ code: "T-1", message: "m", channel: "copy", customer, at: Date.now() })).toBe(false);
  });
});

import { variantIssue } from "./variants";

describe("variantIssue (cart revalidation against the current catalog)", () => {
  const p = { sizes: ["M", "L"], colors: ["Black"] };
  it("accepts valid variants and placeholders for option-less products", () => {
    expect(variantIssue(p, "M", "Black")).toBeNull();
    expect(variantIssue({ sizes: [], colors: [] }, NO_SIZE, NO_COLOR)).toBeNull();
  });
  it("flags removed size, colour, both, and missing product", () => {
    expect(variantIssue(p, "XL", "Black")).toMatch(/سایز/);
    expect(variantIssue(p, "M", "Red")).toMatch(/رنگ/);
    expect(variantIssue(p, "XL", "Red")).toMatch(/سایز و رنگ/);
    expect(variantIssue(undefined, "M", "Black")).toMatch(/کاتالوگ/);
  });
  it("flags stale real values once the product no longer has options, and placeholders once it gains them", () => {
    expect(variantIssue({ sizes: [], colors: [] }, "M", NO_COLOR)).not.toBeNull();
    expect(variantIssue(p, NO_SIZE, NO_COLOR)).not.toBeNull();
  });
});
