"use client";

import { findVariant, NO_COLOR, NO_SIZE, variantIssue } from "@/lib/variants";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "@/components/SafeImage";
import { useCart, type CartItem } from "@/context/CartContext";
import { formatPrice, isOrderable } from "@/data/products";
import {
  buildOrderMessage,
  confirmedRecord,
  getPendingOrder,
  isValidPhone,
  newOrderCode,
  newOrderId,
  saveLocalOrder,
  hasLocalOrder,
  setPendingOrder,
  telegramLink,
  whatsappLink,
  type Customer,
  type OrderLine,
} from "@/lib/order";
import { normalizeIranMobile } from "@/lib/phone";
import { maxQuantityFor } from "@/lib/cart-rules";
import { formatIrrAsToman } from "@/lib/money";
import { readOrder, readOrderWithRetry } from "@/lib/marketplace/orders-client";
import { useLiveCatalog } from "@/lib/use-live-catalog";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { getSessionUser } from "@/lib/marketplace/auth";
import { clearOrderRecovery, loadOrderRecovery, markOrderRecoveryVerified, saveOrderRecovery, type OrderRecovery } from "@/lib/marketplace/order-recovery";
import { useCustomerSession } from "@/lib/customer-auth";
import {
  attemptKey, clearAttemptKey, placeServerOrder,
  type PlaceOrderResult, type RpcClient, type ServerOrderStatus,
} from "@/lib/marketplace/orders-client";

type PricedLine = { item: CartItem; price: number };

/** What the pending screen shows and what "I sent it" confirms: a frozen snapshot of the prepared order. */
type PendingView = {
  id?: string;
  code: string;
  message: string;
  channel: string;
  customer: Customer;
  lines: OrderLine[];
  total: number;
  /** true when restored from a record written before snapshots existed (no lines to preserve) */
  legacy?: boolean;
  orderSaved: boolean;
  pendingSaved: boolean;
  url: string | null;
};

const toOrderLines = (lines: PricedLine[]) =>
  lines.map(({ item, price }) => ({
    productId: item.productId,
    nameFa: item.nameFa,
    size: item.size,
    color: item.color,
    quantity: item.quantity,
    price,
    source: item.source,
  }));

export default function CartPage() {
  const { items, removeItem, updateQuantity, updateVariant, clearCart } = useCart();
  const { products, ready: catalogReady, error: catalogError, source: catalogSource, reload: reloadCatalog } = useLiveCatalog(true);
  const { user: customer, ready: sessionReady } = useCustomerSession();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ code: string; message: string; stored: boolean } | null>(null);
  const [pending, setPending] = useState<PendingView | null>(null);
  const [copyNote, setCopyNote] = useState("");
  const [city, setCity] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false); // synchronous guard: state updates are batched, so rapid clicks could all pass a state check
  /** `verified`: the order was read back from the server. false = created, but its status could not be fetched yet (cart + key are kept). */
  const [online, setOnline] = useState<{ result: Extract<PlaceOrderResult, { ok: true }>; status: ServerOrderStatus; verified: boolean } | null>(null);
  const [recovery, setRecovery] = useState<OrderRecovery | null>(null);
  const [lookupCode, setLookupCode] = useState("");
  const [lookupMsg, setLookupMsg] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [onlineError, setOnlineError] = useState("");

  useEffect(() => {
    const p = getPendingOrder();
    if (p) {
      setPending({
        id: p.id,
        code: p.code,
        message: p.message,
        channel: p.channel,
        customer: p.customer,
        lines: p.lines ?? [],
        total: p.total ?? 0,
        legacy: !Array.isArray(p.lines) || p.lines.length === 0,
        orderSaved: hasLocalOrder(p.code),
        pendingSaved: true,
        url: p.channel === "whatsapp" ? whatsappLink(p.message) : p.channel === "telegram" ? telegramLink() : null,
      });
      setName(p.customer.name);
      setPhone(p.customer.phone);
      setAddress(p.customer.address);
      setNote(p.customer.note);
    }
  }, []);

  // Refresh / new tab after an order was created: load the recovery record. An order whose status was never
  // confirmed to the customer is re-read automatically (cart + key were kept, so nothing was lost).
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const rec = loadOrderRecovery();
    setRecovery(rec);
    if (!rec || rec.verified || Date.now() - rec.createdAt > 7 * 86_400_000) return;
    if (!sessionReady || customer?.source !== "supabase") return;
    const sb = getSupabase() as unknown as RpcClient | null;
    if (!sb) return;
    let active = true;
    void readOrderWithRetry(sb, { id: rec.orderId }).then((read) => {
      if (!active) return;
      const result = resultFromRecord(rec);
      if (read.kind === "ok") {
        markOrderRecoveryVerified();
        clearAttemptKey();
        clearCart();
        setOnline({ result, status: { status: read.order.status, expiresAt: read.order.expiresAt, totalIrr: read.order.totalIrr }, verified: true });
      } else if (read.kind === "not_found") clearOrderRecovery();
      else setOnline({ result, status: null, verified: false });
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run when the session becomes known; helpers are stable in behaviour
  }, [sessionReady, customer?.source]);

  // the logged-in customer's display name pre-fills the form once (never overwrites what was typed)
  useEffect(() => {
    if (customer?.source === "supabase" && customer.displayName && !customer.displayName.includes("@")) setName((n) => n || customer.displayName);
  }, [customer]);

  /**
   * Cart lines re-priced against the live catalog: the price stored at "add" time may be stale.
   * Database mode: the line is resolved to its CURRENT database variant (uuid, price, sellable stock). A line whose
   * variant was deactivated/removed, or whose product is not in the database (old local id), has no `variantId`
   * and can never be ordered online.
   */
  const lines = useMemo(
    () =>
      items.map((item) => {
        const live = catalogReady ? products.find((p) => p.id === item.productId) : undefined;
        const dbMode = catalogSource === "db";
        const variant = live && dbMode ? findVariant(live, item.size, item.color) : undefined;
        const stock = dbMode ? variant?.available ?? 0 : live?.stock;
        const maxQty = catalogReady && live ? maxQuantityFor(stock) : maxQuantityFor(undefined);
        let issue: string | null = null;
        if (catalogReady) {
          issue = variantIssue(live, item.size, item.color);
          if (!issue && dbMode && live && !variant) issue = "این ترکیب سایز و رنگ دیگر موجود نیست.";
          if (!issue && live && item.quantity > maxQty) issue = `تعداد بیشتر از حد مجاز/موجودی است (حداکثر ${maxQty}).`;
        }
        return {
          item,
          price: dbMode ? variant?.price ?? item.price : live?.price ?? item.price,
          orderable: !catalogReady || (live !== undefined && isOrderable(live) && (!dbMode || (!!variant && variant.available >= 1))),
          maxQty,
          issue,
          sizes: live?.sizes?.length ? live.sizes : [item.size],
          colors: live?.colors?.length ? live.colors : [item.color],
          variantId: variant?.id,
          legacyLocal: dbMode && catalogReady && !live,
          live,
        };
      }),
    [items, products, catalogReady, catalogSource]
  );
  /** Size/colour change: in database mode the new combination is resolved to its real variant (uuid, stock, price). */
  const changeVariant = (item: CartItem, live: (typeof lines)[number]["live"], next: { size?: string; color?: string }) => {
    const v = live && catalogSource === "db" ? findVariant(live, next.size ?? item.size, next.color ?? item.color) : undefined;
    updateVariant(item.productId, item.size, item.color, next, v ? { variantId: v.id, stock: v.available, price: v.price } : undefined);
  };

  const totalPrice = lines.reduce((sum, l) => sum + l.price * l.item.quantity, 0);
  const unavailable = lines.filter((l) => !l.orderable);
  const staleVariants = lines.filter((l) => l.orderable && l.issue);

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

  /** Reads the order back; on success shows the confirmation and releases cart + key, otherwise keeps them. */
  const confirmFromServer = async (sb: RpcClient, result: Extract<PlaceOrderResult, { ok: true }>) => {
    const read = await readOrderWithRetry(sb, { id: result.orderId });
    if (read.kind === "ok") {
      markOrderRecoveryVerified();
      clearAttemptKey();
      clearCart();
      setOnline({ result, status: { status: read.order.status, expiresAt: read.order.expiresAt, totalIrr: read.order.totalIrr }, verified: true });
      return true;
    }
    setOnline({ result, status: null, verified: false });
    return false;
  };

  const resultFromRecord = (r: OrderRecovery): Extract<PlaceOrderResult, { ok: true }> =>
    ({ ok: true, orderId: r.orderId, code: r.code, subtotalIrr: r.subtotalIrr, shippingIrr: r.shippingIrr, totalIrr: r.totalIrr });

  const retryStatus = async () => {
    const sb = getSupabase() as unknown as RpcClient | null;
    if (!sb || !online || lookupBusy) return;
    setLookupBusy(true);
    try { await confirmFromServer(sb, online.result); } finally { setLookupBusy(false); }
  };

  /** Finds an order by its public code (ST-…) or id; RLS only returns the caller's own orders. */
  const lookupOrder = async () => {
    const sb = getSupabase() as unknown as RpcClient | null;
    const raw = lookupCode.trim();
    if (!sb || !raw || lookupBusy) return;
    setLookupBusy(true);
    setLookupMsg("");
    try {
      const read = await readOrder(sb, /^[0-9a-f-]{36}$/i.test(raw) ? { id: raw } : { code: raw });
      if (read.kind === "network") { setLookupMsg("ارتباط با سرور برقرار نشد؛ دوباره تلاش کن."); return; }
      if (read.kind === "not_found") { setLookupMsg("سفارشی با این کد برای حساب تو پیدا نشد (مطمئن شو با همان حساب وارد شده‌ای)."); return; }
      const o = read.order;
      setOnline({
        result: { ok: true, orderId: o.id, code: o.code ?? raw, subtotalIrr: o.subtotalIrr ?? o.totalIrr - (o.shippingIrr ?? 0), shippingIrr: o.shippingIrr ?? 0, totalIrr: o.totalIrr },
        status: { status: o.status, expiresAt: o.expiresAt, totalIrr: o.totalIrr },
        verified: true,
      });
    } finally { setLookupBusy(false); }
  };

  if (items.length === 0 && !done && !pending && !online) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center" dir="rtl">
        <h1 className="text-3xl font-bold mb-4">سبد خرید</h1>
        <p className="text-[var(--secondary)] mb-8">سبد خریدت خالیه</p>
        <Link href="/products/" className="inline-flex rounded-full bg-[var(--foreground)] px-8 py-3 text-sm font-medium text-[var(--background)]">مشاهده محصولات</Link>
        {isSupabaseConfigured() && (
          <section className="mt-12 text-right" aria-label="پیگیری سفارش">
            <h2 className="text-sm font-semibold mb-2">سفارش ثبت‌شده را پیدا کن</h2>
            {recovery && <p className="text-xs text-[var(--secondary)] mb-2">آخرین سفارش روی این دستگاه: <b dir="ltr">{recovery.code}</b></p>}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void lookupOrder(); }}>
              <input dir="ltr" value={lookupCode} onChange={(e) => setLookupCode(e.target.value)} placeholder={recovery?.code ?? "ST-XXXXXXXXXX"} aria-label="کد سفارش"
                className="flex-1 rounded-xl border border-[var(--border)] px-3 py-2 text-sm" />
              <button type="submit" disabled={lookupBusy || !lookupCode.trim()} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm disabled:opacity-50">پیگیری</button>
            </form>
            {lookupMsg && <p className="text-xs text-red-600 mt-2" role="alert">{lookupMsg}</p>}
            {!customer && sessionReady && <p className="text-xs text-[var(--secondary)] mt-2">برای پیگیری سفارش ابتدا وارد حساب شو.</p>}
          </section>
        )}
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
    if (unavailable.length) {
      setErrors({ form: "بعضی کالاها دیگر قابل سفارش نیستند؛ آن‌ها را از سبد حذف کن." });
      return;
    }
    if (!catalogReady) {
      setErrors({ form: "کاتالوگ هنوز بارگذاری نشده؛ چند لحظه بعد دوباره تلاش کن." });
      return;
    }
    if (staleVariants.length) {
      setErrors({ form: "سایز یا رنگ بعضی کالاها با کاتالوگ فعلی نمی‌خواند؛ آن‌ها را اصلاح یا حذف کن." });
      return;
    }
    const customer: Customer = {
      name: name.trim(),
      phone: normalizeIranMobile(phone) ?? phone.trim(),
      address: address.trim(),
      note: note.trim(),
    };
    const id = newOrderId();
    const code = newOrderCode();
    const orderLines = toOrderLines(lines);
    const message = buildOrderMessage(code, customer, orderLines);

    const targetUrl = channel === "whatsapp" ? whatsappLink(message) : channel === "telegram" ? telegramLink() : null;
    if (channel === "whatsapp" && !targetUrl) { setErrors({ form: "واتساپ تنظیم نشده." }); return; }
    if (channel === "telegram" && !targetUrl) { setErrors({ form: "تلگرام تنظیم نشده." }); return; }

    // Independent stores: the order history record and the pending (restore-after-refresh) state.
    const orderSaved = saveLocalOrder({ id, code, at: Date.now(), customer, lines: orderLines, total: totalPrice, channel, status: "prepared" });
    const pendingSaved = setPendingOrder({ id, code, message, channel, customer, lines: orderLines, total: totalPrice, at: Date.now() });
    if (channel === "telegram" || channel === "copy") await copyMessage(message);
    // `noopener` makes window.open() return null even on success (HTML spec), so its result says nothing about
    // a blocked popup. We never infer failure from it; the pending screen always offers a real link.
    if (targetUrl) window.open(targetUrl, "_blank", "noopener,noreferrer");
    setPending({ id, code, message, channel, customer, lines: orderLines, total: totalPrice, orderSaved, pendingSaved, url: targetUrl });
  };

  /** Online ordering needs marketplace (database) variants; the local demo catalog has none. */
  // offered only when EVERY line is a live, in-stock database variant without issues (the per-line messages say what to fix)
  const onlineAvailable =
    isSupabaseConfigured() && catalogReady && lines.length > 0 && lines.every((l) => !!l.variantId && l.orderable && !l.issue);
  const legacyLines = lines.filter((l) => l.legacyLocal);

  const placeOnline = async () => {
    if (inFlight.current || submitting) return; // double-click guard; the idempotency key protects retries after a lost response
    setOnlineError("");
    if (!validate()) return;
    if (!city.trim()) { setOnlineError("شهر را وارد کن."); return; }
    if (!customer) { setOnlineError("برای ثبت سفارش آنلاین ابتدا وارد حساب شو."); return; }
    if (!catalogReady || unavailable.length || staleVariants.length) {
      setOnlineError("ابتدا کالاهای ناموجود یا ناسازگار را اصلاح کن.");
      return;
    }
    const client = getSupabase();
    const sb = client as unknown as RpcClient | null;
    if (!sb) { setOnlineError("اتصال به سرور پیکربندی نشده است."); return; }
    inFlight.current = true;
    setSubmitting(true);
    try {
      if (!(await getSessionUser())) { setOnlineError("برای ثبت سفارش آنلاین وارد حساب شو."); return; }
      // ids come from the LIVE database catalog (never from what was stored in the cart); prices are never sent
      const reqLines = lines.map((l) => ({ variantId: l.variantId as string, quantity: l.item.quantity }));
      const signature = JSON.stringify([reqLines, name.trim(), normalizeIranMobile(phone), city.trim(), address.trim(), note.trim()]);
      const result = await placeServerOrder(sb, {
        customer: { name, phone, city, address },
        lines: reqLines,
        note,
        idempotencyKey: attemptKey(signature),
      });
      if (!result.ok) {
        if (result.kind === "conflict") clearAttemptKey(); // this key is burnt for a different payload: next attempt gets a fresh one
        if (result.kind === "stock" || result.kind === "unavailable") reloadCatalog(); // show the real, current stock
        setOnlineError(result.retryable ? `${result.message} (با همان دکمه دوباره تلاش کن؛ سفارش تکراری ثبت نمی‌شود.)` : result.message);
        return;
      }
      // 1) persist what the server returned BEFORE touching anything else, 2) read the order back,
      // 3) only then clear the cart and the idempotency key. A failed read keeps both: re-submitting returns the same order.
      saveOrderRecovery({ orderId: result.orderId, code: result.code, subtotalIrr: result.subtotalIrr, shippingIrr: result.shippingIrr, totalIrr: result.totalIrr, createdAt: Date.now(), verified: false });
      await confirmFromServer(sb, result);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const confirmSent = () => {
    if (!pending) return;
    // Modern pending orders: the snapshot the message was built from. Legacy ones (no lines): the current cart.
    const cartLines = toOrderLines(lines);
    const ok = saveLocalOrder(
      confirmedRecord(
        {
          id: pending.id, code: pending.code, message: pending.message, channel: pending.channel, customer: pending.customer,
          lines: pending.legacy ? undefined : pending.lines,
          total: pending.legacy ? undefined : pending.total,
          at: Date.now(),
        },
        { lines: cartLines }
      )
    );
    // The customer confirmed the message was sent: finishing must not depend on local storage.
    setPendingOrder(null);
    setDone({ code: pending.code, message: pending.message, stored: ok });
    setPending(null);
    clearCart();
  };

  if (online) {
    const r = online.result;
    return (
      <div className="mx-auto max-w-2xl px-4 py-16" dir="rtl">
        <h1 className="text-2xl font-bold mb-2">سفارش ثبت شد · {r.code}</h1>
        {!online.verified && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 mb-3 text-xs text-amber-800" role="alert">
            سفارش روی سرور ثبت شده است، اما وضعیت آن هنوز از سرور خوانده نشد. سبد و شناسه‌ی درخواست نگه داشته شده‌اند و ثبت دوباره، سفارش تکراری نمی‌سازد.
            کد سفارش را نگه دار: <b dir="ltr">{r.code}</b>
            <div className="mt-2"><button type="button" onClick={() => void retryStatus()} disabled={lookupBusy} className="rounded-full border border-amber-400 px-3 py-1 disabled:opacity-50">{lookupBusy ? "در حال بررسی…" : "بررسی دوباره‌ی وضعیت"}</button></div>
          </div>
        )}
        <p className="text-sm mb-1">وضعیت: <b>{!online.status ? "نامشخص (خوانده نشد)" : online.status.status === "pending_payment" ? "در انتظار پرداخت" : online.status.status}</b></p>
        <p className="text-sm mb-1">جمع کالا: {formatIrrAsToman(r.subtotalIrr)} · ارسال: {formatIrrAsToman(r.shippingIrr)}</p>
        <p className="text-sm mb-4 font-semibold">قابل پرداخت: {formatIrrAsToman(r.totalIrr)}</p>
        <p className="text-xs text-amber-700 mb-3" role="note">
          پرداخت هنوز انجام نشده است. درگاه پرداخت آنلاین فعلاً فعال نیست؛ این سفارش فقط ثبت (و موجودی رزرو) شده و تا تأیید پرداخت «در انتظار پرداخت» می‌ماند.
        </p>
        <p className="text-xs text-[var(--secondary)] mb-6">
          موجودی برای مدت محدود برایت نگه داشته می‌شود و در صورت عدم پرداخت آزاد می‌شود. مبالغ را سرور محاسبه کرده است.
          {online.status?.expiresAt ? ` مهلت: ${new Date(online.status.expiresAt).toLocaleString("fa-IR")}` : ""}
        </p>
        <Link href="/products/" onClick={() => { if (online.verified) clearOrderRecovery(); }} className="rounded-full bg-[var(--foreground)] px-5 py-2.5 text-sm text-[var(--background)]">ادامه خرید</Link>
      </div>
    );
  }

  if (pending) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16" dir="rtl">
        <h1 className="text-2xl font-bold mb-2">درخواست آماده است · {pending.code}</h1>
        <p className="text-sm text-[var(--secondary)] mb-4">
          سبد هنوز خالی نشده. بعد از ارسال تأیید کن.{" "}
          {pending.pendingSaved ? "با Refresh هم این مرحله برمی‌گردد." : null}
        </p>
        {!pending.pendingSaved && (
          <p className="text-sm text-red-600 mb-4" role="alert">
            این مرحله روی این دستگاه ذخیره نشد (حافظه مرورگر پر است یا بسته است) و با Refresh برنمی‌گردد؛ متن را همین حالا کپی یا ارسال کن.
          </p>
        )}
        {!pending.orderSaved && (
          <p className="text-sm text-red-600 mb-4" role="alert">
            رکورد سفارش در تاریخچه‌ی این دستگاه ذخیره نشد.
          </p>
        )}
        <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-4 text-xs mb-4 select-text">{pending.message}</pre>
        {errors.form && <p className="text-sm text-red-600 mb-3">{errors.form}</p>}
        {copyNote && <p className="text-xs text-[var(--secondary)] mb-3" role="status">{copyNote}</p>}
        <div className="flex flex-wrap gap-3">
          {pending.url && (
            <a href={pending.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[var(--border)] px-5 py-2.5 text-sm">
              {pending.channel === "whatsapp" ? "باز کردن واتساپ" : "باز کردن تلگرام"}
            </a>
          )}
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
        <h1 className="text-2xl font-bold mb-2">
          {done.stored ? "درخواست ثبت محلی شد" : "درخواست ارسال شد"} · {done.code}
        </h1>
        {!done.stored && (
          <p className="text-sm text-red-600 mb-4" role="alert">رکورد سفارش روی این دستگاه ذخیره نشد؛ متن زیر را نگه دار.</p>
        )}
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
        {lines.map(({ item, price, orderable, sizes, colors, issue, maxQty, live, legacyLocal }) => {
          return (
            <div key={`${item.productId}-${item.size}-${item.color}`} className="flex gap-4 p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)]">
              <div className="relative w-24 h-28 shrink-0 rounded-xl overflow-hidden bg-[var(--muted)]">
                <Image src={item.image} alt={item.nameFa} fill className="object-cover" sizes="96px" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold">{item.nameFa}</h3>
                {orderable && issue && (
                  <p className="mt-1 text-xs text-red-600">{issue} سایز/رنگ را دوباره انتخاب کن یا کالا را حذف کن.</p>
                )}
                {!orderable && (
                  <p className="mt-1 text-xs text-red-600">
                    {legacyLocal ? "این کالا از کاتالوگ آزمایشی است و در فروشگاه واقعی سفارش آنلاین ندارد؛ از سبد حذفش کن." : "این کالا فعلاً قابل سفارش نیست."}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {(item.size !== NO_SIZE || sizes.some((s) => s !== NO_SIZE)) && (<label className="flex items-center gap-1">سایز
                    <select className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1" value={item.size}
                      onChange={(e) => changeVariant(item, live, { size: e.target.value })}>
                      {!sizes.includes(item.size) && <option value={item.size}>{item.size} (ناموجود)</option>}
                      {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>)}
                  {(item.color !== NO_COLOR || colors.some((c) => c !== NO_COLOR)) && (<label className="flex items-center gap-1">رنگ
                    <select className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1" value={item.color}
                      onChange={(e) => changeVariant(item, live, { color: e.target.value })}>
                      {!colors.includes(item.color) && <option value={item.color}>{item.color} (ناموجود)</option>}
                      {colors.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>)}
                </div>
                <p className="mt-2 text-sm">
                  <span className="text-[var(--secondary)]">واحد:</span> {formatPrice(price)}
                  {" · "}
                  <span className="font-semibold">جمع ردیف: {formatPrice(price * item.quantity)}</span>
                </p>
                <div className="flex items-center gap-3 mt-3">
                  <button type="button" aria-label="کاهش" onClick={() => updateQuantity(item.productId, item.size, item.color, Math.max(1, item.quantity - 1))} className="w-8 h-8 rounded-lg border border-[var(--border)]">−</button>
                  <span className="text-sm w-6 text-center">{item.quantity}</span>
                  <button type="button" aria-label="افزایش" onClick={() => updateQuantity(item.productId, item.size, item.color, Math.min(maxQty, item.quantity + 1))} disabled={item.quantity >= maxQty} className="w-8 h-8 rounded-lg border border-[var(--border)] disabled:opacity-40">+</button>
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
          {onlineAvailable && (
            <div>
              <label htmlFor="cart-city" className="block text-sm font-medium mb-1">شهر (برای ثبت آنلاین)</label>
              <input id="cart-city" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm bg-[var(--background)]" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
            </div>
          )}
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
            {isSupabaseConfigured() && catalogError && <p className="text-sm text-red-600" role="alert">{catalogError} <button type="button" className="underline" onClick={reloadCatalog}>تلاش دوباره</button></p>}
            {isSupabaseConfigured() && legacyLines.length > 0 && (
              <p className="text-xs text-amber-700" role="note">بعضی کالاهای سبد از کاتالوگ آزمایشی‌اند؛ تا حذفشان، ثبت آنلاین فعال نمی‌شود.</p>
            )}
            {onlineAvailable && sessionReady && !customer && (
              <p className="text-sm" role="note">برای ثبت سفارش آنلاین <Link href="/auth/login/?next=/cart/" className="underline">وارد شو</Link> یا <Link href="/auth/register/?next=/cart/" className="underline">ثبت‌نام کن</Link> (سبدت حفظ می‌شود).</p>
            )}
            {onlineAvailable && (
              <>
                <button type="button" disabled={submitting || !customer} onClick={placeOnline} className="w-full rounded-full bg-[var(--accent,var(--foreground))] py-3.5 text-sm text-[var(--background)] disabled:opacity-50">
                  {submitting ? "در حال ثبت…" : "ثبت سفارش آنلاین (قیمت و موجودی از سرور)"}
                </button>
                {onlineError && <p className="text-sm text-red-600" role="alert">{onlineError}</p>}
              </>
            )}
            <button type="button" onClick={() => prepare("whatsapp")} className="w-full rounded-full bg-[var(--foreground)] py-3.5 text-sm text-[var(--background)]">آماده‌سازی درخواست · واتساپ</button>
            <button type="button" onClick={() => prepare("telegram")} className="w-full rounded-full border border-[var(--border)] bg-[var(--background)] py-3 text-sm">آماده‌سازی درخواست · تلگرام</button>
            <button type="button" onClick={() => prepare("copy")} className="w-full rounded-full border border-[var(--border)] py-3 text-sm">ذخیره محلی + کپی متن</button>
          </div>
        </div>
      </div>
    </div>
  );
}
