// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmLogout } from "./ConfirmLogout";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let el: HTMLDivElement;
let root: Root;
const btn = (t: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent === t) as HTMLButtonElement | undefined;

beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe("ConfirmLogout", () => {
  it("does not log out on the first tap; cancel closes without logging out", async () => {
    const out = vi.fn();
    act(() => root.render(createElement(ConfirmLogout, { onConfirm: out }, "خروج")));
    await act(async () => { btn("خروج")!.click(); });
    expect(document.body.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(out).not.toHaveBeenCalled();
    await act(async () => { btn("انصراف")!.click(); });
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(out).not.toHaveBeenCalled();
  });
  it("Escape closes; confirm logs out exactly once", async () => {
    const out = vi.fn();
    act(() => root.render(createElement(ConfirmLogout, { onConfirm: out }, "خروج")));
    await act(async () => { btn("خروج")!.click(); });
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    await act(async () => { btn("خروج")!.click(); });
    await act(async () => { btn("بله، خارج شو")!.click(); });
    expect(out).toHaveBeenCalledTimes(1);
  });
});
