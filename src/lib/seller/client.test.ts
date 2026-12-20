import { describe, expect, it, vi } from "vitest";
import { mapSellerError, saveProduct, type SellerClient } from "./client";
import { emptyForm, type SellerForm } from "./model";

const form = (): SellerForm => ({
  ...emptyForm(), titleFa: "کت پشمی", categorySlug: "coat",
  variants: [{ size: "L", color: "سیاه", sku: "", priceToman: "100", compareToman: "", quantity: "2", active: true }],
  images: [{ kind: "new", blob: new Blob(["x"]), mime: "image/jpeg", preview: "" }],
});

function mock(rpc: SellerClient["rpc"], uploadErr: { message: string } | null = null) {
  const remove = vi.fn(async () => ({ data: null, error: null }));
  const upload = vi.fn(async () => ({ data: null, error: uploadErr }));
  const client = {
    rpc,
    from: () => { throw new Error("unused"); },
    storage: { from: () => ({ upload, remove, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) },
  } as unknown as SellerClient;
  return { client, remove, upload };
}

describe("mapSellerError", () => {
  it("maps permission, session, network", () => {
    expect(mapSellerError({ code: "42501", message: "permission denied" }).ok).toBe(false);
    expect(mapSellerError({ code: "PGRST301", message: "x" })).toMatchObject({ kind: "session" });
    expect(mapSellerError({ message: "Failed to fetch" })).toMatchObject({ kind: "network" });
  });
});

describe("saveProduct", () => {
  it("uploads under sellers/<id>/ then calls the RPC once", async () => {
    const rpc = vi.fn(async () => ({ data: { product_id: "p1", created: true, status: "pending_review", needs_review: true, removed_image_paths: [] }, error: null }));
    const { client, upload } = mock(rpc as unknown as SellerClient["rpc"]);
    const r = await saveProduct(client, "S1", form(), true);
    expect(r).toMatchObject({ ok: true, productId: "p1", status: "pending_review" });
    expect((upload.mock.calls[0] as unknown as [string])[0]).toMatch(/^sellers\/S1\/.+\.jpg$/);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("removes uploaded files on a definite RPC failure", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "22023", message: "نامعتبر" } }));
    const { client, remove } = mock(rpc as unknown as SellerClient["rpc"]);
    const r = await saveProduct(client, "S1", form(), false);
    expect(r.ok).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
  });
  it("keeps uploaded files when the outcome is unknown (network)", async () => {
    const rpc = vi.fn(async () => { throw new Error("Failed to fetch"); });
    const { client, remove } = mock(rpc as unknown as SellerClient["rpc"]);
    const r = await saveProduct(client, "S1", form(), false);
    expect(r).toMatchObject({ ok: false, kind: "network" });
    expect(remove).not.toHaveBeenCalled();
  });
  it("does not call the RPC when upload fails", async () => {
    const rpc = vi.fn();
    const { client } = mock(rpc as unknown as SellerClient["rpc"], { message: "boom" });
    const r = await saveProduct(client, "S1", form(), false);
    expect(r.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("refuses a second concurrent save of the same product", async () => {
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    const rpc = vi.fn(async () => { await gate; return { data: { product_id: "p1", status: "draft" }, error: null }; });
    const { client } = mock(rpc as unknown as SellerClient["rpc"]);
    const first = saveProduct(client, "S1", form(), false);
    await new Promise((r) => setTimeout(r, 0));
    const second = await saveProduct(client, "S1", form(), false);
    expect(second).toMatchObject({ ok: false, kind: "busy" });
    release();
    expect((await first).ok).toBe(true);
  });
  it("validation failure never touches storage or RPC", async () => {
    const rpc = vi.fn();
    const { client, upload } = mock(rpc as unknown as SellerClient["rpc"]);
    const r = await saveProduct(client, "S1", { ...form(), titleFa: "" }, false);
    expect(r.ok).toBe(false);
    expect(upload).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
