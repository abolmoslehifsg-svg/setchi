// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import SellerIndexPage from "@/app/seller/page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { replace.mockClear(); document.body.innerHTML = ""; });

describe("/seller", () => {
  it("forwards to the existing dashboard (auth stays in SellerGate) and shows a fallback link", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    await act(async () => { createRoot(el).render(createElement(SellerIndexPage)); });
    expect(replace).toHaveBeenCalledWith("/seller/dashboard/");
    expect(el.querySelector("a")?.getAttribute("href")).toMatch(/^\/seller\/dashboard\/?$/);
  });
});
