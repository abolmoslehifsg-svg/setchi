import { describe, expect, it } from "vitest";
import { normalizeIranMobile } from "./phone";
import { isValidPhone } from "./order";

describe("normalizeIranMobile", () => {
  it.each([
    ["09123456780", "09123456780"],
    ["0912 345 6780", "09123456780"],
    ["0912-345-6780", "09123456780"],
    ["(0912) 345 6780", "09123456780"],
    ["+989123456780", "09123456780"],
    ["+98 912 345 6780", "09123456780"],
    ["00989123456780", "09123456780"],
    ["989123456780", "09123456780"],
    ["۰۹۱۲۳۴۵۶۷۸۰", "09123456780"],
    ["٠٩١٢٣٤٥٦٧٨٠", "09123456780"],
    ["0912‌345‌6780", "09123456780"],
    ["09351112233", "09351112233"],
    // structurally valid numbers must never be rejected by "looks fake" heuristics
    ["09111111111", "09111111111"],
    ["09120000000", "09120000000"],
    ["09123456789", "09123456789"],
    ["09987654321", "09987654321"],
  ])("accepts %s", (input, out) => expect(normalizeIranMobile(input)).toBe(out));

  it.each([
    "", "abc", "1234567890", "0912345678", "091234567801", "02112345678", "+989", "+98912345678",
    "0912 111 11111", "+19123456780", "9123456780", "0912345678a", "+9809123456780",
  ])("rejects %s", (input) => expect(normalizeIranMobile(input)).toBeNull());

  it("isValidPhone no longer accepts any 10 digits", () => {
    expect(isValidPhone("1234567890")).toBe(false);
    expect(isValidPhone("09123456780")).toBe(true);
  });
});
