"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/context/CartContext";
import { formatPrice } from "@/data/products";
import {
  buildOrderMessage,
  isValidPhone,
  newOrderCode,
  telegramLink,
  whatsappLink,
  type Customer,
} from "@/lib/order";

const ORDERS_KEY = "setchi_orders_local_v1";

function saveLocalOrder(payload: unknown) {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(list) ? [payload, ...list].slice(0, 40) : [payload];
    localStorage.setItem(ORDERS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export default function CartPage() {
  const { items, removeItem, updateQuantity, totalPrice, clearCart } = useCart();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ code: string; message: string } | null>(null);

  if (items.length === 0 && !done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center" dir="rtl">
        <h1 className="text-3xl font-bold mb-4">سبد خرید</h1>
        <p className="text-[var(--secondary)] mb-8">سبد خریدت خالیه</p>
        <Link href="/products/" className="inline-flex rounded-full bg-[var(--foreground)] px-8 py-3 text-sm font-medium text-[var(--background)]">
          مشاهده محصولات
        </Link>
      </div>
    );
  }

  const submit = (channel: "whatsapp" | "telegram" | "copy") => {
    setError("");
    const customer: Customer = { name, phone, address, note };
    if (!name.trim() || !isValidPhone(phone) || !address.trim()) {
      setError("نام، موبایل معتبر و آدرس لازم است.");
      return;
    }
    const code = newOrderCode();
    const lines = items.map((item) => ({
      productId: item.productId,
      nameFa: item.nameFa,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
      price: item.price,
      source: item.source,
    }));
    const message = buildOrderMessage(code, customer, lines);
    saveLocalOrder({ code, at: Date.now(), customer, lines, total: totalPrice, channel });
    if (channel === "whatsapp") {
      const url = whatsappLink(message);
      if (!url) { setError("واتساپ سفارش تنظیم نشده."); return; }
      window.open(url, "_blank", "noopener,noreferrer");
    } else if (channel === "telegram") {
      const url = telegramLink();
      if (!url) { setError("تلگرام سفارش تنظیم نشده."); return; }
      void navigator.clipboard?.writeText(message);
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      void navigator.clipboard?.writeText(message);
    }
    setDone({ code, message });
    clearCart();
  };

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16" dir="rtl">
        <h1 className="text-2xl font-bold mb-2">سفارش ثبت شد · {done.code}</h1>
        <p className="text-sm text-[var(--secondary)] mb-6">بدون درگاه آنلاین — موجودی و ارسال پس از تأیید دستی.</p>
        <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-4 text-xs mb-6">{done.message}</pre>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm" onClick={() => navigator.clipboard?.writeText(done.message)}>کپی متن سفارش</button>
          <Link href="/products/" className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]">ادامه خرید</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16" dir="rtl">
      <div className="flex items-center justify-between mb-10">
        <h1 className="text-3xl font-bold">سبد خرید</h1>
        <button type="button" onClick={clearCart} className="text-sm text-[var(--secondary)]">خالی کردن سبد</button>
      </div>
      <div className="space-y-4">
        {items.map((item) => (
          <div key={`${item.productId}-${item.size}-${item.color}`} className="flex gap-4 p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)]">
            <div className="relative w-24 h-28 shrink-0 rounded-xl overflow-hidden bg-[var(--muted)]">
              <Image src={item.image} alt={item.nameFa} fill className="object-cover" sizes="96px" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold">{item.nameFa}</h3>
              <p className="text-sm text-[var(--secondary)] mt-1">سایز: {item.size} · رنگ: {item.color}</p>
              <p className="font-medium mt-2">{formatPrice(item.price)}</p>
              <div className="flex items-center gap-3 mt-3">
                <button type="button" onClick={() => updateQuantity(item.productId, item.size, item.color, item.quantity - 1)} className="w-8 h-8 rounded-lg border border-[var(--border)]">−</button>
                <span className="text-sm w-6 text-center">{item.quantity}</span>
                <button type="button" onClick={() => updateQuantity(item.productId, item.size, item.color, item.quantity + 1)} className="w-8 h-8 rounded-lg border border-[var(--border)]">+</button>
                <button type="button" onClick={() => removeItem(item.productId, item.size, item.color)} className="mr-auto text-sm text-red-600">حذف</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-3">
          <h2 className="font-bold text-lg">اطلاعات سفارش</h2>
          <input className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)]" placeholder="نام و نام خانوادگی" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)]" placeholder="موبایل" value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
          <textarea className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)] min-h-[80px]" placeholder="آدرس کامل ارسال" value={address} onChange={(e) => setAddress(e.target.value)} />
          <textarea className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)] min-h-[60px]" placeholder="توضیحات (اختیاری)" value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="p-6 rounded-2xl bg-[var(--muted)]">
          <div className="flex items-center justify-between mb-6">
            <span className="text-lg font-medium">جمع تقریبی کالا</span>
            <span className="text-2xl font-bold">{formatPrice(totalPrice)}</span>
          </div>
          <div className="space-y-2">
            <button type="button" onClick={() => submit("whatsapp")} className="w-full rounded-full bg-[var(--foreground)] py-3.5 text-sm text-[var(--background)]">ثبت و ارسال در واتساپ</button>
            <button type="button" onClick={() => submit("telegram")} className="w-full rounded-full border border-[var(--border)] bg-[var(--background)] py-3 text-sm">ثبت و باز کردن تلگرام</button>
            <button type="button" onClick={() => submit("copy")} className="w-full rounded-full border border-[var(--border)] py-3 text-sm">ثبت محلی + کپی متن</button>
          </div>
        </div>
      </div>
    </div>
  );
}
