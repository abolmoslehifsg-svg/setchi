import { describe, expect, it } from "vitest";
import { buildSavePayload, dbToUiStatus, mapAdminProducts, toProductInput, uiToDbStatus, validateProductInput, type UiStatus } from "./admin-products-model";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (status: string) => ({
  id: U(501), seller_id: U(101), title: "T", title_fa: "محصول", description_fa: "", status, tags: [], created_at: "2026-01-01",
  seller: { id: U(101), shop_name: "S", status: "approved" }, category: null, product_images: [],
  product_variants: [{ id: U(9), size: "M", color: "Black", price: 8_900_000, compare_at_price: null, is_active: true, inventory: { quantity: 4, reserved: 0 } }],
});

describe("product status model: every database status survives a read -> edit -> save round trip", () => {
  it.each(["draft", "pending_review", "active", "inactive", "rejected"])("%s is not changed by dbToUiStatus -> uiToDbStatus", (db) => {
    expect(uiToDbStatus(dbToUiStatus(db))).toBe(db);
  });
  it.each(["pending_review", "rejected"] as const)("editing an unrelated field of a %s product sends the SAME status", (db) => {
    const [p] = mapAdminProducts([row(db)]).products;
    expect(p.status).toBe(db);
    const input = { ...toProductInput(p), descriptionFa: "فقط توضیح عوض شد" };
    expect(validateProductInput(input)).toBeNull();
    expect(buildSavePayload(input, p.id, []).status).toBe(db);
  });
  it("an explicit change by the admin is honoured (rejected -> draft, pending_review -> open)", () => {
    const [p] = mapAdminProducts([row("rejected")]).products;
    expect(buildSavePayload({ ...toProductInput(p), status: "draft" as UiStatus }, p.id, []).status).toBe("draft");
    expect(buildSavePayload({ ...toProductInput(p), status: "open" as UiStatus }, p.id, []).status).toBe("active");
  });
  it("active/inactive keep their UI words (open/closed)", () => {
    expect(dbToUiStatus("active")).toBe("open");
    expect(dbToUiStatus("inactive")).toBe("closed");
  });
});
