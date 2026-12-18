import { describe, expect, it } from "vitest";
import { bulkPrice, deleteAdminProduct, importProductRows, listAdminProducts, listOrphanImages, saveAdminProduct, setAdminProductStatus, type AdminClient } from "./admin-products-client";
import { parseProductCsv } from "@/lib/admin-csv";
import type { ProductInput } from "@/lib/admin-products-model";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SELLER = U(101), PID = U(501);

type Call = { kind: string; args: unknown[] };
type Reply = { data?: unknown; error?: { message: string; code?: string; status?: number } | null };

/** Fake PostgREST/Storage client: scripted replies, every call recorded. */
function fake(script: { rpc?: (fn: string, args: Record<string, unknown>) => Reply | Promise<Reply>; upload?: (path: string) => Reply; select?: (table: string) => Reply; remove?: Reply }) {
  const calls: Call[] = [];
  const client: AdminClient = {
    rpc: async (fn, args) => { calls.push({ kind: "rpc", args: [fn, args] }); const r = await (script.rpc?.(fn, args) ?? { data: null }); return { data: r.data ?? null, error: r.error ?? null }; },
    from: (table) => ({ select: (cols) => { calls.push({ kind: "select", args: [table, cols] }); const q = { order: () => q, then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => Promise.resolve((() => { const r = script.select?.(table) ?? { data: [] }; return { data: r.data ?? null, error: r.error ?? null }; })()).then(a, b) }; return q as never; } }),
    storage: { from: () => ({
      upload: async (path) => { calls.push({ kind: "upload", args: [path] }); const r = script.upload?.(path) ?? { data: {} }; return { data: r.data ?? null, error: r.error ?? null }; },
      remove: async (paths) => { calls.push({ kind: "remove", args: [paths] }); const r = script.remove ?? { data: [] }; return { data: r.data ?? null, error: r.error ?? null }; },
      getPublicUrl: (p) => ({ data: { publicUrl: `https://cdn.test/${p}` } }),
    }) },
  };
  return { client, calls, of: (k: string) => calls.filter((c) => c.kind === k) };
}

const blob = (n = 10) => new Blob([new Uint8Array(n)], { type: "image/jpeg" });
const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  sellerId: SELLER, titleFa: "هودی تست", status: "draft", images: [],
  variants: [{ size: "M", color: "Black", priceToman: 890_000, quantity: 5 }], ...over,
});
const OK = { data: { product_id: PID, created: true, status: "draft", removed_image_paths: [], deactivated_variants: 0 } };

describe("no Supabase client: nothing is written anywhere", () => {
  it("every operation fails with `unconfigured` (never a local fallback)", async () => {
    const rs = await Promise.all([listAdminProducts(null), saveAdminProduct(null, input()), deleteAdminProduct(null, PID), setAdminProductStatus(null, PID, "open"), bulkPrice(null, null, "discount", 10), listOrphanImages(null)]);
    for (const r of rs) expect(r).toMatchObject({ ok: false, kind: "unconfigured" });
  });
});

describe("saveAdminProduct", () => {
  it("sends ONE rpc with IRR money (toman x 10), a generated id and the DB status; returns what the server said", async () => {
    const f = fake({ rpc: () => OK });
    const r = await saveAdminProduct(f.client, input({ status: "open", variants: [{ size: "M", color: "Black", priceToman: 890_000, compareAtToman: 990_000, quantity: 5 }] }), { newId: () => PID });
    expect(r).toMatchObject({ ok: true, productId: PID, created: true });
    expect(f.of("rpc")).toHaveLength(1);
    const [fn, args] = f.of("rpc")[0].args as [string, { p_product: Record<string, unknown> }];
    expect(fn).toBe("admin_save_product");
    expect(args.p_product).toMatchObject({ id: PID, seller_id: SELLER, status: "active", title_fa: "هودی تست" });
    expect((args.p_product.variants as Record<string, unknown>[])[0]).toMatchObject({ size: "M", color: "Black", price_irr: 8_900_000, compare_at_price_irr: 9_900_000, quantity: 5, is_active: true });
  });

  it("invalid data is rejected BEFORE any network call", async () => {
    const f = fake({ rpc: () => OK });
    for (const bad of [
      input({ titleFa: " " }), input({ sellerId: "x" }), input({ variants: [] }),
      input({ variants: [{ size: "M", color: "Black", priceToman: 0, quantity: 1 }] }),
      input({ variants: [{ size: "M", color: "Black", priceToman: 10.5, quantity: 1 }] }),
      input({ variants: [{ size: "M", color: "Black", priceToman: 100, quantity: -1 }] }),
      input({ variants: [{ size: "M", color: "Black", priceToman: 100, compareAtToman: 50, quantity: 1 }] }),
      input({ variants: [{ size: "M", color: "Black", priceToman: 100, quantity: 1 }, { size: "m", color: "black", priceToman: 100, quantity: 1 }] }),
      input({ status: "open", variants: [{ size: "M", color: "Black", priceToman: 100, quantity: 1, active: false }] }),
      input({ images: [{ kind: "new", blob: blob(3 * 1024 * 1024), mime: "image/jpeg" }] }),
      input({ images: [{ kind: "new", blob: blob(), mime: "image/gif" }] }),
      input({ images: Array.from({ length: 9 }, () => ({ kind: "existing" as const, url: "https://x/a.jpg", storagePath: null })) }),
    ]) {
      expect(await saveAdminProduct(f.client, bad)).toMatchObject({ ok: false, kind: "validation" });
    }
    expect(f.calls).toEqual([]);
  });

  it("uploads new images first, sends their public URL + storage path, and deletes images the server says were replaced", async () => {
    const f = fake({ rpc: () => ({ data: { ...OK.data, created: false, removed_image_paths: [`products/${PID}/old.jpg`] } }) });
    const r = await saveAdminProduct(f.client, input({ id: PID, images: [{ kind: "existing", url: "https://x/keep.jpg", storagePath: null }, { kind: "new", blob: blob(), mime: "image/png" }] }));
    expect(r).toMatchObject({ ok: true, created: false, cleanupFailed: [] });
    const order = f.calls.map((c) => c.kind);
    expect(order).toEqual(["upload", "rpc", "remove"]); // upload BEFORE the db write, removal of replaced objects AFTER it
    const path = f.of("upload")[0].args[0] as string;
    expect(path).toMatch(new RegExp(`^products/${PID}/[0-9a-f-]{36}\\.png$`));
    const imgs = ((f.of("rpc")[0].args[1] as { p_product: { images: unknown[] } }).p_product.images);
    expect(imgs).toEqual([{ url: "https://x/keep.jpg" }, { url: `https://cdn.test/${path}`, storage_path: path }]);
    expect(f.of("remove")[0].args[0]).toEqual([`products/${PID}/old.jpg`]);
  });

  it("failed DB write -> no success, and the objects uploaded by this call are removed", async () => {
    const f = fake({ rpc: () => ({ error: { message: "قیمت واریانت نامعتبر است", code: "22023" } }) });
    const r = await saveAdminProduct(f.client, input({ images: [{ kind: "new", blob: blob(), mime: "image/jpeg" }, { kind: "new", blob: blob(), mime: "image/webp" }] }), { newId: () => PID });
    expect(r).toMatchObject({ ok: false, kind: "validation" });
    expect(f.of("remove")[0].args[0]).toEqual(f.of("upload").map((u) => u.args[0]));
    expect(f.of("remove")[0].args[0]).toHaveLength(2);
  });

  it("network error on the db call: outcome unknown -> failure is reported, uploaded objects are KEPT (the save may have committed)", async () => {
    const f = fake({ rpc: () => ({ error: { message: "TypeError: Failed to fetch" } }) });
    const r = await saveAdminProduct(f.client, input({ images: [{ kind: "new", blob: blob(), mime: "image/jpeg" }] }));
    expect(r).toMatchObject({ ok: false, kind: "network", retryable: true });
    expect(f.of("remove")).toEqual([]);
  });

  it("a thrown exception from the client is a failure, not a crash and not a success", async () => {
    const f = fake({ rpc: () => { throw new Error("boom: fetch failed"); } });
    expect(await saveAdminProduct(f.client, input())).toMatchObject({ ok: false });
  });

  it("failed upload -> no db call, earlier uploads of this call are removed", async () => {
    let n = 0;
    const f = fake({ rpc: () => OK, upload: () => (++n === 2 ? { error: { message: "Payload too large" } } : { data: {} }) });
    const r = await saveAdminProduct(f.client, input({ images: [{ kind: "new", blob: blob(), mime: "image/jpeg" }, { kind: "new", blob: blob(), mime: "image/jpeg" }] }));
    expect(r).toMatchObject({ ok: false, kind: "storage" });
    expect(f.of("rpc")).toEqual([]);
    expect((f.of("remove")[0].args[0] as string[]).length).toBe(2);
  });

  it("cleanup that fails after a committed save is reported (still a success: the product IS saved)", async () => {
    const f = fake({ rpc: () => ({ data: { ...OK.data, removed_image_paths: ["products/x/a.jpg"] } }), remove: { error: { message: "storage down" } } });
    expect(await saveAdminProduct(f.client, input({ id: PID }))).toMatchObject({ ok: true, cleanupFailed: ["products/x/a.jpg"] });
  });

  it("maps authorization/session/permission errors to readable failures (never success)", async () => {
    const cases: [{ message: string; code?: string; status?: number }, string][] = [
      [{ message: "admin access required", code: "42501" }, "forbidden"],
      [{ message: "JWT expired", code: "PGRST301", status: 401 }, "session"],
      [{ message: "permission denied for function admin_save_product", code: "42501" }, "session"],
      [{ message: "محصول با این مشخصات هست", code: "23505" }, "conflict"],
      [{ message: "کمتر از مقدار رزروشده", code: "23514" }, "validation"],
    ];
    for (const [error, kind] of cases) {
      const r = await saveAdminProduct(fake({ rpc: () => ({ error }) }).client, input());
      expect(r).toMatchObject({ ok: false, kind });
      expect((r as { message: string }).message.length).toBeGreaterThan(5);
    }
  });

  it("a double click on the same product sends ONE request (the second is refused as busy), and a retry with the same id reuses it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    const f = fake({ rpc: async () => { await gate; return OK; } });
    const a = saveAdminProduct(f.client, input(), { newId: () => PID });
    const b = saveAdminProduct(f.client, input({ id: PID }));
    expect(await b).toMatchObject({ ok: false, kind: "busy" });
    release();
    expect(await a).toMatchObject({ ok: true });
    expect(f.of("rpc")).toHaveLength(1);
    expect(await saveAdminProduct(f.client, input({ id: PID }))).toMatchObject({ ok: true }); // guard released afterwards
  });

  it("an empty server answer is not reported as success", async () => {
    expect(await saveAdminProduct(fake({ rpc: () => ({ data: null }) }).client, input())).toMatchObject({ ok: false });
  });
});

describe("delete / status / bulk price / list", () => {
  it("delete: deleted removes Storage objects; archived keeps them; errors are failures", async () => {
    const del = fake({ rpc: () => ({ data: { result: "deleted", removed_image_paths: ["products/a/1.jpg"] } }) });
    expect(await deleteAdminProduct(del.client, PID)).toMatchObject({ ok: true, result: "deleted", cleanupFailed: [] });
    expect(del.of("remove")).toHaveLength(1);
    const arch = fake({ rpc: () => ({ data: { result: "archived" } }) });
    expect(await deleteAdminProduct(arch.client, PID)).toMatchObject({ ok: true, result: "archived" });
    expect(arch.of("remove")).toEqual([]);
    expect(await deleteAdminProduct(fake({ rpc: () => ({ error: { message: "رزرو فعال", code: "23503" } }) }).client, PID)).toMatchObject({ ok: false, kind: "blocked" });
    expect(await deleteAdminProduct(fake({ rpc: () => ({ error: { message: "admin access required", code: "42501" } }) }).client, PID)).toMatchObject({ ok: false, kind: "forbidden" });
    expect(await deleteAdminProduct(fake({}).client, "not-a-uuid")).toMatchObject({ ok: false, kind: "validation" });
  });

  it("status change goes through the rpc with the DB vocabulary; bulk price validates ranges client-side", async () => {
    const f = fake({ rpc: () => ({ data: { status: "active" } }) });
    expect(await setAdminProductStatus(f.client, PID, "open")).toMatchObject({ ok: true });
    expect(f.of("rpc")[0].args).toEqual(["admin_set_product_status", { p_id: PID, p_status: "active" }]);
    const b = fake({ rpc: () => ({ data: { variants_changed: 3 } }) });
    expect(await bulkPrice(b.client, "hoodie", "discount", 10)).toMatchObject({ ok: true, variantsChanged: 3 });
    for (const [m, p] of [["discount", 91], ["increase", 201], ["discount", -1], ["discount", NaN]] as const) expect(await bulkPrice(b.client, null, m, p)).toMatchObject({ ok: false, kind: "validation" });
    expect(b.of("rpc")).toHaveLength(1);
  });

  it("list maps rows (IRR -> toman once) and reports a database error instead of an empty list", async () => {
    const row = { id: PID, seller_id: SELLER, title: "T", title_fa: "تی", description_fa: "d", status: "active", tags: ["a"], created_at: "2026-01-01",
      seller: { id: SELLER, shop_name: "Shop", status: "approved" }, category: { slug: "hoodie", name_fa: "هودی" },
      product_images: [{ url: "https://x/b.jpg", storage_path: "products/p/b.jpg", sort_order: 2 }, { url: "https://x/a.jpg", storage_path: null, sort_order: 1 }],
      product_variants: [{ id: U(9), size: "M", color: "Black", price: 8_900_000, compare_at_price: 9_900_000, is_active: true, inventory: { quantity: 5, reserved: 2 } }] };
    const r = await listAdminProducts(fake({ select: () => ({ data: [row] }) }).client);
    expect(r.ok && r.products[0]).toMatchObject({ id: PID, status: "open", sellerName: "Shop", categorySlug: "hoodie" });
    if (r.ok) {
      expect(r.products[0].variants[0]).toMatchObject({ priceToman: 890_000, compareAtToman: 990_000, quantity: 5, reserved: 2 });
      expect(r.products[0].images.map((i) => i.url)).toEqual(["https://x/a.jpg", "https://x/b.jpg"]);
    }
    expect(await listAdminProducts(fake({ select: () => ({ error: { message: "permission denied for table products", code: "42501" } }) }).client)).toMatchObject({ ok: false, kind: "session" });
    const odd = await listAdminProducts(fake({ select: () => ({ data: [{ ...row, product_variants: [{ ...row.product_variants[0], price: 8_900_005 }] }] }) }).client);
    expect(odd.ok && odd.products).toEqual([]); // not shown rather than shown with a wrong price
    expect(odd.ok && odd.skipped).toHaveLength(1);
  });
});

describe("CSV import through the database", () => {
  const CSV = ["nameFa,category,price,stock,sizes,colors", "تی‌شرت تست,oversized-tshirt,500000,5,M;L,Black", "کمربند تست,accessories,120000,3,,", "تی‌شرت تست,oversized-tshirt,999,1,S,Red", ",hoodie,100,1,M,Black", "بدون قیمت,hoodie,,1,M,Black"].join("\n");
  const cats = [{ id: U(1), slug: "oversized-tshirt", name: "تی‌شرت" }, { id: U(2), slug: "accessories", name: "اکسسوری" }];

  it("creates drafts through admin_save_product, reports rejected rows, and never creates the same product twice", async () => {
    const parsed = parseProductCsv(CSV);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rejected).toHaveLength(3);
    const f = fake({ rpc: (_fn, a) => ({ data: { product_id: (a.p_product as { id: string }).id, created: true, status: "draft", removed_image_paths: [] } }) });
    const r = await importProductRows(f.client, parsed.rows, { sellerId: SELLER, categories: cats, existing: [] });
    expect(r).toMatchObject({ ok: true, added: 2, updated: 0, skipped: 0 });
    const sent = f.of("rpc").map((c) => (c.args[1] as { p_product: { id: string; status: string; variants: unknown[]; category_slug: string } }).p_product);
    expect(sent.every((p) => p.status === "draft")).toBe(true);
    expect(sent[0].variants).toHaveLength(2); // M, L x Black
    expect(sent[0].category_slug).toBe("oversized-tshirt");
    // same file again -> same ids (so the database upserts instead of duplicating)
    const f2 = fake({ rpc: (_fn, a) => ({ data: { product_id: (a.p_product as { id: string }).id, created: false, status: "draft", removed_image_paths: [] } }) });
    await importProductRows(f2.client, parsed.rows, { sellerId: SELLER, categories: cats, existing: [] });
    expect(f2.of("rpc").map((c) => (c.args[1] as { p_product: { id: string } }).p_product.id)).toEqual(sent.map((p) => p.id));
  });

  it("an existing identical product is skipped; a changed price updates it in place; an authorization failure aborts the import", async () => {
    const parsed = parseProductCsv(CSV);
    const seed = fake({ rpc: (_fn, a) => ({ data: { product_id: (a.p_product as { id: string }).id, created: true, status: "draft", removed_image_paths: [] } }) });
    await importProductRows(seed.client, parsed.rows, { sellerId: SELLER, categories: cats, existing: [] });
    const ids = seed.of("rpc").map((c) => (c.args[1] as { p_product: { id: string } }).p_product);
    const existing = ids.map((p, i) => ({ id: p.id, sellerId: SELLER, sellerName: "S", sellerStatus: "approved", categorySlug: i ? "accessories" : "oversized-tshirt", categoryName: "", titleFa: parsed.rows[i].titleFa, title: "", descriptionFa: "", status: "draft" as const, dbStatus: "draft", tags: [], images: [], createdAt: "",
      variants: (p as unknown as { variants: { size: string; color: string; price_irr: number; quantity: number }[] }).variants.map((v, k) => ({ id: U(900 + i * 10 + k), size: v.size, color: v.color, priceToman: v.price_irr / 10, compareAtToman: null, quantity: v.quantity, reserved: 0, active: true })) }));
    const again = fake({ rpc: () => OK });
    expect(await importProductRows(again.client, parsed.rows, { sellerId: SELLER, categories: cats, existing })).toMatchObject({ ok: true, added: 0, updated: 0, skipped: 2 });
    expect(again.calls).toEqual([]);
    const changed = parseProductCsv("nameFa,category,price,stock\nکمربند تست,accessories,150000,9");
    const upd = fake({ rpc: (_fn, a) => ({ data: { product_id: (a.p_product as { id: string }).id, created: false, status: "draft", removed_image_paths: [] } }) });
    expect(await importProductRows(upd.client, changed.rows, { sellerId: SELLER, categories: cats, existing })).toMatchObject({ ok: true, added: 0, updated: 1 });
    const v = (upd.of("rpc")[0].args[1] as { p_product: { variants: { id?: string; price_irr: number; quantity: number }[] } }).p_product.variants[0];
    expect(v).toMatchObject({ id: U(910), price_irr: 1_500_000, quantity: 9 }); // same variant id -> updated in place
    const denied = fake({ rpc: () => ({ error: { message: "admin access required", code: "42501" } }) });
    const r = await importProductRows(denied.client, parsed.rows, { sellerId: SELLER, categories: cats, existing: [] });
    expect(r).toMatchObject({ ok: false, kind: "forbidden" });
    expect(denied.of("rpc")).toHaveLength(1);
  });

  it("parser keeps rejected-row reporting (no cut-off) and rejects absurd numbers", () => {
    const rows = Array.from({ length: 80 }, (_, i) => `,hoodie,${i + 1},1,M,Black`);
    expect(parseProductCsv(["nameFa,category,price,stock,sizes,colors", ...rows].join("\n")).rejected).toHaveLength(80);
    const r = parseProductCsv("nameFa,category,price,stock\nA,accessories," + "9".repeat(30) + ",1\nB,accessories,100,x");
    expect(r.rows).toEqual([]);
    expect(r.rejected).toHaveLength(2);
  });
});
