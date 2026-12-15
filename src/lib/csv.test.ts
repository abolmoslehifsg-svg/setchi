import { describe, expect, it } from "vitest";
import { detectDelimiter, parseCsv } from "./csv";

const cells = (t: string) => parseCsv(t).records.map((r) => r.cells);

describe("parseCsv", () => {
  it("keeps semicolon-separated sizes and colours in ONE cell of a comma file", () => {
    expect(cells("تی‌شرت تست,oversized-tshirt,500000,5,M;L,Black;White")[0]).toEqual([
      "تی‌شرت تست", "oversized-tshirt", "500000", "5", "M;L", "Black;White",
    ]);
  });
  it("supports quoted commas, semicolons, escaped quotes and newlines", () => {
    const r = cells('a,"b,c","d;e","say ""hi""","line1\nline2"');
    expect(r[0]).toEqual(["a", "b,c", "d;e", 'say "hi"', "line1\nline2"]);
  });
  it("uses the semicolon as delimiter only when the header is semicolon-separated (Excel fa-IR), with quoted comma lists", () => {
    expect(detectDelimiter("nameFa;price;sizes\nx;1;M")).toBe(";");
    expect(cells('nameFa;price;sizes\nپیراهن;1000;"M,L"')[1]).toEqual(["پیراهن", "1000", "M,L"]);
  });
  it("handles empty fields, CRLF, BOM and blank lines", () => {
    const r = parseCsv("﻿a,b,c\r\n1,,3\r\n\r\n,,\r\n4,5,").records;
    expect(r.map((x) => x.cells)).toEqual([["a", "b", "c"], ["1", "", "3"], ["4", "5", ""]]);
  });
  it("reports the physical start line of each record", () => {
    const r = parseCsv('h1,h2\n"a\nb",1\nc,2').records;
    expect(r.map((x) => x.line)).toEqual([1, 2, 4]);
  });
});
