// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PasswordField } from "./PasswordField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let el: HTMLElement; let submitted = 0;

function Form() {
  const [v, setV] = useState("");
  return createElement("form", { onSubmit: (e: { preventDefault(): void }) => { e.preventDefault(); submitted++; } },
    createElement(PasswordField, { value: v, onChange: (e: { target: { value: string } }) => setV(e.target.value), "aria-label": "رمز عبور", className: "w-full" }));
}
beforeEach(() => { submitted = 0; el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); act(() => root.render(createElement(Form))); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

const input = () => el.querySelector("input") as HTMLInputElement;
const btn = () => el.querySelector("button") as HTMLButtonElement;
const type = (v: string) => act(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(input(), v); input().dispatchEvent(new Event("input", { bubbles: true }));
});

describe("PasswordField", () => {
  it("starts hidden; the button toggles password ⇄ text and keeps the typed value", () => {
    type("S3cret pass");
    expect(input().type).toBe("password");
    act(() => btn().click());
    expect(input().type).toBe("text");
    expect(input().value).toBe("S3cret pass");
    act(() => btn().click());
    expect(input().type).toBe("password");
    expect(input().value).toBe("S3cret pass");
  });
  it("accessible: labelled button (changes with state), aria-pressed, type=button (never submits), LTR input, no overlap padding", () => {
    expect(btn().type).toBe("button");
    expect(btn().getAttribute("aria-label")).toBe("نمایش رمز عبور");
    expect(btn().getAttribute("aria-pressed")).toBe("false");
    act(() => btn().click());
    expect(btn().getAttribute("aria-label")).toBe("پنهان کردن رمز عبور");
    expect(btn().getAttribute("aria-pressed")).toBe("true");
    expect(submitted).toBe(0);
    expect(input().getAttribute("dir")).toBe("ltr");
    expect(input().style.paddingRight).toBe("2.75rem");
    expect(btn().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("the input stays editable after toggling", () => {
    act(() => btn().click());
    type("abc");
    expect(input().value).toBe("abc");
  });
});
