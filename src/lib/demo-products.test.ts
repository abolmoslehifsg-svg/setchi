import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ configured: false }));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => h.configured, getSupabase: () => null }));

import { getDemoProductById } from "@/lib/demo-products";
import { products, productHref } from "@/data/products";

beforeEach(() => { h.configured = false; });

describe("getDemoProductById", () => {
  it("demo mode (no Supabase): resolves bundled sample ids", () => {
    expect(getDemoProductById(products[0].id)?.id).toBe(products[0].id);
  });
  it("database mode: sample ids never resolve, so no sample price/stock/link can reach the UI", () => {
    h.configured = true;
    expect(getDemoProductById(products[0].id)).toBeUndefined();
    expect(getDemoProductById("p1")).toBeUndefined();
  });
  it("unknown ids are undefined in both modes", () => {
    expect(getDemoProductById("nope")).toBeUndefined();
    h.configured = true;
    expect(getDemoProductById("nope")).toBeUndefined();
  });
  it("product links keep using the single /products/view/?id= convention with the id as given", () => {
    expect(productHref("11111111-1111-4111-8111-111111111111")).toBe("/products/view/?id=11111111-1111-4111-8111-111111111111");
  });
});
