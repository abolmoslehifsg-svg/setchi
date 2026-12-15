// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  buildOrderMessage, confirmedRecord, getPendingOrder, newOrderCode, newOrderId, saveLocalOrder, setPendingOrder,
  type Customer, type LocalOrderRecord, type OrderLine,
} from "./order";
import { readList } from "./storage";

afterEach(() => localStorage.clear());

const customer: Customer = { name: "Ali", phone: "09123456780", address: "Tehran, Azadi st. 12", note: "" };
const lines: OrderLine[] = [{ productId: "p1", nameFa: "x", size: "M", color: "Black", quantity: 2, price: 1000 }];
const stored = () => readList<LocalOrderRecord>("setchi_local_orders_v1");

describe("pending order snapshot (A1)", () => {
  it("prepare -> restore -> confirm keeps the original customer, lines and total even if the live form/cart changed", () => {
    const id = newOrderId();
    const code = newOrderCode();
    const message = buildOrderMessage(code, customer, lines);
    expect(saveLocalOrder({ id, code, at: 1, customer, lines, total: 2000, channel: "copy", status: "prepared" })).toBe(true);
    expect(setPendingOrder({ id, code, message, channel: "copy", customer, lines, total: 2000, at: Date.now() })).toBe(true);

    // later: page reloaded, the form now holds different data and the cart changed
    const restored = getPendingOrder()!;
    expect(restored.customer).toEqual(customer);
    const rec = confirmedRecord(restored, { lines: [], total: 999999 });
    expect(saveLocalOrder(rec)).toBe(true);

    const all = stored();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id, code, status: "confirmed", total: 2000, customer });
    expect(all[0].lines).toEqual(lines);
    expect(message).toContain("Ali");
    expect(message).toContain("09123456780");
  });
  it("legacy pending record (no lines): real fallback from the cart, total recalculated from those lines", () => {
    const legacy = { code: "ST-OLD", message: "m", channel: "copy", customer, at: 1 };
    const rec = confirmedRecord(legacy, { lines, total: 999999 /* a wrong hint must not be trusted */ });
    expect(rec.lines).toEqual(lines);
    expect(rec.total).toBe(2000);
    expect(Array.isArray(rec.lines)).toBe(true);
  });
  it.each([[undefined], [[]], [null as unknown as undefined]])("legacy lines=%j never yields a missing lines array", (l) => {
    const rec = confirmedRecord({ code: "ST-L", message: "m", channel: "copy", customer, at: 1, lines: l, total: 5 }, { lines });
    expect(rec.lines).toEqual(lines);
    expect(rec.total).toBe(2000);
    const none = confirmedRecord({ code: "ST-L", message: "m", channel: "copy", customer, at: 1, lines: l }, { lines: [] });
    expect(none.lines).toEqual([]);
    expect(none.total).toBe(0);
  });
  it("modern pending record: the snapshot wins over a different current cart (historical data is not overwritten)", () => {
    const cart: OrderLine[] = [{ ...lines[0], productId: "other", quantity: 9, price: 77 }];
    const rec = confirmedRecord({ code: "ST-N", message: "m", channel: "copy", customer, at: 1, lines, total: 2000 }, { lines: cart });
    expect(rec.lines).toEqual(lines);
    expect(rec.total).toBe(2000);
  });
  it("a corrupted snapshot (invalid lines) is not stored; the total always matches the stored lines", () => {
    const bad = [{ productId: "p", quantity: -1 }] as unknown as OrderLine[];
    const rec = confirmedRecord({ code: "ST-C", message: "m", channel: "copy", customer, at: 1, lines: bad, total: 123 }, { lines });
    expect(rec.lines).toEqual(lines);
    expect(rec.total).toBe(2000);
    const badTotal = confirmedRecord({ code: "ST-T", message: "m", channel: "copy", customer, at: 1, lines, total: Number.NaN }, { lines: [] });
    expect(badTotal.lines).toEqual(lines);
    expect(badTotal.total).toBe(2000);
  });
});

describe("order identifiers (A6)", () => {
  it("codes are 10 Crockford chars and do not collide over 50k draws", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50_000; i++) seen.add(newOrderCode());
    expect(seen.size).toBe(50_000);
    for (const c of [...seen].slice(0, 100)) expect(c).toMatch(/^ST-[0-9A-HJKMNP-TV-Z]{10}$/);
  });
  it("ids are unique", () => {
    expect(new Set(Array.from({ length: 5000 }, newOrderId)).size).toBe(5000);
  });
  it("a different order with the same code is NOT silently overwritten", () => {
    const a: LocalOrderRecord = { id: "A", code: "ST-SAME", at: 1, customer, lines, total: 1, channel: "copy" };
    const b: LocalOrderRecord = { id: "B", code: "ST-SAME", at: 2, customer: { ...customer, name: "Other" }, lines, total: 2, channel: "copy" };
    expect(saveLocalOrder(a)).toBe(true);
    expect(saveLocalOrder(b)).toBe(false);
    expect(stored()).toHaveLength(1);
    expect(stored()[0].customer.name).toBe("Ali");
  });
  it("the same order (same id) is upserted, legacy records (no id) still match by code", () => {
    const a: LocalOrderRecord = { id: "A", code: "ST-1", at: 1, customer, lines, total: 1, channel: "copy", status: "prepared" };
    saveLocalOrder(a);
    saveLocalOrder({ ...a, status: "confirmed" });
    expect(stored()).toHaveLength(1);
    expect(stored()[0].status).toBe("confirmed");
    localStorage.clear();
    saveLocalOrder({ code: "ST-L", at: 1, customer, lines, total: 1, channel: "copy" });
    saveLocalOrder({ code: "ST-L", at: 2, customer, lines, total: 1, channel: "copy", status: "confirmed" });
    expect(stored()).toHaveLength(1);
  });
});
