// @vitest-environment jsdom
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })), local: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ isSupabaseConfigured: () => true, getSupabase: () => ({ rpc: h.rpc }) }));
vi.mock("@/lib/admin-stats", () => ({ recordVisit: h.local }));
import { VisitTracker } from "./VisitTracker";

const mount = async () => { const el = document.createElement("div"); const r = createRoot(el); await act(async () => { r.render(createElement(VisitTracker)); }); await act(async () => {}); r.unmount(); };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); h.rpc.mockClear(); h.local.mockClear(); window.history.pushState({}, "", "/"); });

describe("VisitTracker in Supabase mode (mock client)", () => {
  it("pings record_visit once per session with an anonymous id and never uses the local counter", async () => {
    await mount(); await mount();
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith("record_visit", { p_visitor: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/) });
    expect(h.local).not.toHaveBeenCalled();
  });
  it("does not count admin pages", async () => {
    window.history.pushState({}, "", "/admin/");
    await mount();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
