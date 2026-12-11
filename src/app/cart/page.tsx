"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { formatPrice, getProductById } from "@/data/products";
import {
  buildOrderMessage,
  getPendingOrder,
  isValidPhone,
  newOrderCode,
  saveLocalOrder,
  setPendingOrder,
  telegramLink,
  whatsappLink,
  type Customer,
} from "@/lib/order";

export default function CartPage() {
  const { items, removeItem, updateQuantity, updateVariant, totalPrice, clearCart } = useCart();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ code: string; message: string } | null>(null);
  const [pending, setPending] = useState<{ code: string; message: string; channel: string } | null>(null);
  const [copyNote, setCopyNote] = useState("");

  useEffect(() => {
    const p = getPendingOrder();
    if (p) {
      setPending({ code: p.code, message: p.message, channel: p.channel });
      setName(p.customer.name);
      setPhone(p.customer.phone);
      setAddress(p.customer.address);
      setNote(p.customer.note);
    }
  }, []);

  const meta = useMemo(() => {
    const map: Record<string, { sizes: string[]; colors: string[] }> = {};
    for (const it of items) {
      if (map[it.productId]) continue;
      const p = getProductById(it.productId);
      map[it.productId] = {
        sizes: p?.sizes?.length ? p.sizes : [it.size],
        colors: p?.colors?.length ? p.colors : [it.color],
      };
    }
    return map;
  }, [items]);

  const copyMessage = async (message: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
        setCopyNote("متن کپی شد.");
      } else setCopyNote("کپی خودکار ممکن نشد؛ متن را دستی انتخاب کن.");
    } catch {
      setCopyNote("کپی ناموفق بود؛ متن را دستی انتخاب کن.");
    }
  };

  if (items.length === 0 && !done && !pending) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center" dir="rtl">
        <h1 className="text-3xl font-bold mb-4">سبد خرید</h1>
        <p className="text-[var(--secondary)] mb-8">سبد خریدت خالیه</p>
        <Link href="/products/" className="inline-flex rounded-full bg-[var(--foreground)] px-8 py-3 text-sm font-medium text-[var(--background)]">مشاهده محصولات</Link>
      </div>
    );
  }

  const validate = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "نام را وارد کن.";
    if (!isValidPhone(phone)) next.phone = "موبایل معتبر وارد کن.";
    if (!address.trim() || address.trim().length < 8) next.address = "آدرس کامل‌تری بنویس.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const prepare = async (channel: "whatsapp" | "telegram" | "copy") => {
    if (!validate()) return;
    const customer: Customer = { name: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() };
    const code = newOrderCode();
    const lines = items.map((item) => ({
      productId: item.productId, nameFa: item.nameFa, size: item.size, color: item.color,
      quantity: item.quantity, price: item.price, source: item.source,
    }));
    const message = buildOrderMessage(code, customer, lines);

    if (channel === "whatsapp") {
      const url = whatsappLink(message);
      if (!url) { setErrors({ form: "واتساپ تنظیم نشده." }); return; }
      saveLocalOrder({ code, at: Date.now(), customer, lines, total: totalPrice, channel: "whatsapp", status: "prepared" });
      const win = window.open(url, "_blank", "noopener,noreferrer");
      setPendingOrder({ code, message, channel: "whatsapp", customer, at: Date.now() });
      setPending({ code, message, channel: "whatsapp" });
      if (!win) setErrors({ form: "پنجره مسدود شد. متن را کپی کن." });
      return;
    }
    if (channel === "telegram") {
      const url = telegramLink();
      if (!url) { setErrors({ form: "تلگرام تنظیم نشده." }); return; }
      saveLocalOrder({ code, at: Date.now(), customer, lines, total: totalPrice, channel: "telegram", status: "prepared" });
      await copyMessage(message);
      const win = window.open(url, "_blank", "noopener,noreferrer");
      setPendingOrder({ code, message, channel: "telegram", customer, at: Date.now() });
      setPending({ code, message, channel: "telegram" });
      if (!win) setErrors({ form: "پنجره مسدود شد. متن کپی شده است." });
      return;
    }
    saveLocalOrder({ code, at: Date.now(), customer, lines, total: totalPrice, channel: "copy", status: "prepared" });
    await copyMessage(message);
    setPendingOrder({ code, message, channel: "copy", customer, at: Date.now() });
    setPending({ code, message, channel: "copy" });
  };

  const confirmSent = () => {
    if (!pending) return;
    const customer: Customer = { name: name.trim(), phone: phone.trim(), address: address.trim(), note: note.trim() };
    saveLocalOrder({
      code: pending.code,
      at: Date.now(),
      customer,
      lines: items.map((item) => ({
        productId: item.productId, nameFa: item.nameFa, size: item.size, color: item.color,
        quantity: item.quantity, price: item.price, source: item.source,
      })),
      total: totalPrice,
      channel: pending.channel,
      status: "confirmed",
    });
    setPendingOrder(null);
    setDone({ code: pending.code, message: pending.message });
    setPending(null);
    clearCart();
  };

  if (pending) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16" dir="rtl">
        <h1 className="text-2xl font-bold mb-2">درخواست آماده است · {pending.code}</h1>
        <p className="text-sm text-[var(--secondary)] mb-4">سبد هنوز خالی نشده. بعد از ارسال تأیید کن. با Refresh هم این مرحله برمی‌گردد.</p>
        <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-4 text-xs mb-4 select-text">{pending.message}</pre>
        {errors.form && <p className="text-sm text-red-600 mb-3">{errors.form}</p>}
        {copyNote && <p className="text-xs text-[var(--secondary)] mb-3" role="status">{copyNote}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm" onClick={() => copyMessage(pending.message)}>کپی متن</button>
          <button type="button" className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]" onClick={confirmSent}>ارسال کردم · خالی کردن سبد</button>
          <button type="button" className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm" onClick={() => { setPending(null); setPendingOrder(null); }}>برگشت به سبد</button>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16" dir="rtl">
        <h1 className="text-2xl font-bold mb-2">درخواست ثبت محلی شد · {done.code}</h1>
        <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-4 text-xs mb-6 select-text">{done.message}</pre>
        <Link href="/products/" className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]">ادامه خرید</Link>
      </div>
    );
  }

  const field = (key: string) =>
    `w-full rounded-xl border px-3 py-2.5 text-sm bg-[var(--background)] ${errors[key] ? "border-red-500" : "border-[var(--border)]"}`;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16" dir="rtl">
      <div className="flex items-center justify-between mb-10">
        <h1 className="text-3xl font-bold">سبد خرید</h1>
        <button type="button" onClick={() => { if (window.confirm("سبد کاملاً خالی شود؟")) clearCart(); }} className="text-sm text-[var(--secondary)]">خالی کردن سبد</button>
      </div>
      <div className="space-y-4">
        {items.map((item) => {
          const m = meta[item.productId] || { sizes: [item.size], colors: [item.color] };
          return (
            <div key={`${item.productId}-${item.size}-${item.color}`} className="flex gap-4 p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)]">
              <div className="relative w-24 h-28 shrink-0 rounded-xl overflow-hidden bg-[var(--muted)]">
                <Image src={item.image} alt={item.nameFa} fill className="object-cover" sizes="96px" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold">{item.nameFa}</h3>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <label className="flex items-center gap-1">سایز
                    <select className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1" value={item.size}
                      onChange={(e) => updateVariant(item.productId, item.size, item.color, { size: e.target.value })}>
                      {m.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1">رنگ
                    <select className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1" value={item.color}
                      onChange={(e) => updateVariant(item.productId, item.size, item.color, { color: e.target.value })}>
                      {m.colors.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-sm">
                  <span className="text-[var(--secondary)]">واحد:</span> {formatPrice(item.price)}
                  {" · "}
                  <span className="font-semibold">جمع ردیف: {formatPrice(item.price * item.quantity)}</span>
                </p>
                <div className="flex items-center gap-3 mt-3">
                  <button type="button" aria-label="کاهش" onClick={() => updateQuantity(item.productId, item.size, item.color, Math.max(1, item.quantity - 1))} className="w-8 h-8 rounded-lg border border-[var(--border)]">−</button>
                  <span className="text-sm w-6 text-center">{item.quantity}</span>
                  <button type="button" aria-label="افزایش" onClick={() => updateQuantity(item.productId, item.size, item.color, item.quantity + 1)} className="w-8 h-8 rounded-lg border border-[var(--border)]">+</button>
                  <button type="button" onClick={() => removeItem(item.productId, item.size, item.color)} className="mr-auto text-sm text-red-600">حذف</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-4">
          <h2 className="font-bold text-lg">اطلاعات درخواست سفارش</h2>
          <div>
            <label htmlFor="cart-name" className="block text-sm font-medium mb-1">نام و نام خانوادگی</label>
            <input id="cart-name" className={field("name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>
          <div>
            <label htmlFor="cart-phone" className="block text-sm font-medium mb-1">موبایل</label>
            <input id="cart-phone" className={field("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" autoComplete="tel" inputMode="tel" />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
          </div>
          <div>
            <label htmlFor="cart-address" className="block text-sm font-medium mb-1">آدرس کامل ارسال</label>
            <textarea id="cart-address" className={field("address") + " min-h-[80px]"} value={address} onChange={(e) => setAddress(e.target.value)} />
            {errors.address && <p className="mt-1 text-xs text-red-600">{errors.address}</p>}
          </div>
          <div>
            <label htmlFor="cart-note" className="block text-sm font-medium mb-1">توضیحات (اختیاری)</label>
            <textarea id="cart-note" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)] min-h-[60px]" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {errors.form && <p className="text-sm text-red-600">{errors.form}</p>}
        </div>
        <div className="p-6 rounded-2xl bg-[var(--muted)]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-lg font-medium">جمع تقریبی کالا</span>
            <span className="text-2xl font-bold">{formatPrice(totalPrice)}</span>
          </div>
          <p className="text-xs text-[var(--secondary)] mb-6">هزینه ارسال بعد از تأیید درخواست اعلام می‌شود.</p>
          <div className="space-y-2">
            <button type="button" onClick={() => prepare("whatsapp")} className="w-full rounded-full bg-[var(--foreground)] py-3.5 text-sm text-[var(--background)]">آماده‌سازی درخواست · واتساپ</button>
            <button type="button" onClick={() => prepare("telegram")} className="w-full rounded-full border border-[var(--border)] bg-[var(--background)] py-3 text-sm">آماده‌سازی درخواست · تلگرام</button>
            <button type="button" onClick={() => prepare("copy")} className="w-full rounded-full border border-[var(--border)] py-3 text-sm">ذخیره محلی + کپی متن</button>
          </div>
        </div>
      </div>
    </div>
  );
}
