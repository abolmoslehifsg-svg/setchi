import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE client (mock): cart lines are stored as (variant, quantity) only; rebuilt from the live catalog on read.
const h = vi.hoisted(() => ({ rpc: vi.fn(), cartRows: [] as unknown[], catalogRows: [] as unknown[], err: null as null | { message: string } }));
vi.mock("./supabase/client", () => ({
  getSupabase: () => ({
    rpc: h.rpc,
    from: (t: string) => ({ select: () => {
      const q: Record<string, unknown> = { eq: () => q, in: () => q, order: () => q };
      q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(t === "cart_items" ? { data: h.err ? null : h.cartRows, error: h.err } : t === "storefront_stock" ? { data: [{ variant_id: V, product_id: P, available: 3 }], error: null } : { data: h.catalogRows, error: null }).then(res, rej);
      return q;
    } }),
  }),
  isSupabaseConfigured: () => true,
}));
import { pullCart, pushCart } from "./cart-sync";
import type { CartItem } from "@/context/CartContext";

const P = "00000000-0000-4000-8000-000000000001", V = "00000000-0000-4000-8000-000000000100";
const line = (o: Partial<CartItem> = {}): CartItem => ({ productId: P, nameFa: "تی‌شرت", price: 1, image: "i", size: "M", color: "b", quantity: 2, variantId: V, ...o });
beforeEach(() => { h.rpc.mockReset(); h.err = null; h.cartRows = []; h.catalogRows = []; });

describe("cart-sync (mock client)", () => {
  it("pushes only database lines, with quantity clamped and NO price", async () => {
    h.rpc.mockResolvedValue({ data: 1, error: null });
    const r = await pushCart([line({ quantity: 99 }), line({ variantId: undefined, productId: "p1" })]);
    expect(r).toEqual({ ok: true, value: 1 });
    expect(h.rpc).toHaveBeenCalledWith("replace_my_cart", { p_items: [{ variant_id: V, quantity: 10 }] });
  });
  it("a rejected push is a failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
    expect((await pushCart([line()])).ok).toBe(false);
  });
  it("a failed read is an error (the caller must not overwrite the account cart)", async () => {
    h.err = { message: "x" };
    expect((await pullCart()).ok).toBe(false);
  });
  it("empty account cart reads as empty", async () => {
    expect(await pullCart()).toEqual({ ok: true, value: [] });
  });
});
