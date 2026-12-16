"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** classes of the wrapper (e.g. `flex-1`); the input keeps `className` */
  wrapperClassName?: string;
};

const EyeIcon = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

/**
 * Password input with a show/hide button. The button is a real <button type="button"> (keyboard: Tab + Enter/Space,
 * never submits the form), toggles only the input `type` so the typed value is untouched, and keeps the field LTR
 * (passwords are LTR) with the control on the physical right so it never overlaps the text.
 */
export function PasswordField({ className = "", wrapperClassName = "", style, ...rest }: Props) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className={`relative ${wrapperClassName}`} dir="ltr">
      <input
        {...rest}
        type={visible ? "text" : "password"}
        className={className}
        style={{ ...style, paddingRight: "2.75rem" }}
        dir="ltr"
      />
      <button
        type="button"
        id={id}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        aria-pressed={visible}
        title={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-e-xl text-[var(--secondary)] hover:text-[var(--foreground)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <EyeIcon off={visible} />
      </button>
    </div>
  );
}
