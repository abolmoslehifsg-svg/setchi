// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// FAKE auth client (mock, not Supabase). Real e-mail delivery and redirect allow-listing are NOT verified here.
const h = vi.hoisted(() => ({ calls: [] as { fn: string; args: unknown[] }[], err: null as null | { message: string } }));
vi.mock("./supabase/client", () => ({
  getSupabase: () => ({ auth: {
    resetPasswordForEmail: async (...args: unknown[]) => { h.calls.push({ fn: "reset", args }); return { error: h.err }; },
    updateUser: async (...args: unknown[]) => { h.calls.push({ fn: "update", args }); return { error: h.err }; },
  } }),
  isSupabaseConfigured: () => true,
}));
import { changeEmail, requestPasswordReset, setNewPassword } from "./account-security";

beforeEach(() => { h.calls = []; h.err = null; });
describe("account-security (mock client)", () => {
  it("rejects invalid input before any call", async () => {
    expect((await requestPasswordReset("nope")).ok).toBe(false);
    expect((await setNewPassword("short")).ok).toBe(false);
    expect((await changeEmail("x")).ok).toBe(false);
    expect(h.calls).toEqual([]);
  });
  it("reset e-mail redirects to /auth/reset/ on this origin", async () => {
    expect((await requestPasswordReset("a@b.co")).ok).toBe(true);
    expect(JSON.stringify(h.calls[0].args)).toContain("/auth/reset/");
  });
  it("server errors are surfaced", async () => {
    h.err = { message: "weak" };
    expect(await setNewPassword("longenough1")).toEqual({ ok: false, error: "weak" });
  });
});
