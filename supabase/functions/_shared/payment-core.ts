/**
 * Payment boundary (runs ONLY in Supabase Edge Functions — never in the browser bundle, which is a static export).
 * Pure TypeScript with injected dependencies so every rule is unit-tested without Deno/Supabase (see supabase/tests/payment-core.test.ts).
 *
 * Rules enforced here:
 *  - the amount is ALWAYS read from the order on the server; the browser never supplies it;
 *  - a browser redirect / query string is never proof of payment: only provider.verify() (a server-to-server call) is;
 *  - settlement is idempotent (replayed callbacks are safe) and a payment the order can no longer accept becomes 'review', not lost;
 *  - no provider configured ⇒ explicit PROVIDER_NOT_CONFIGURED (HTTP 503). Nothing is ever simulated as paid.
 */
export type VerifyResult = { status: "verified" | "failed" | "cancelled"; providerRef?: string };
export interface PaymentProvider {
  readonly name: string;
  /** Creates the payment at the provider. Returns the reference/authority and where to send the customer. */
  initiate(input: { orderId: string; amountIrr: number; callbackUrl: string; description: string }): Promise<{ ref: string; redirectUrl: string }>;
  /** Server-to-server verification of a reference for the amount WE expect. Must not trust `query` for the outcome. */
  verify(input: { ref: string; amountIrr: number; query: Record<string, string> }): Promise<VerifyResult>;
}

export class ProviderNotConfigured extends Error {
  code = "PROVIDER_NOT_CONFIGURED" as const;
  constructor() { super("no payment provider is configured"); }
}

/** Adapters are registered by name; none ships enabled. Add one (see docs/PAYMENT_INTEGRATION.md) and set PAYMENT_PROVIDER. */
export function resolveProvider(name: string | undefined, adapters: Record<string, () => PaymentProvider>): PaymentProvider {
  const make = name ? adapters[name] : undefined;
  if (!make) throw new ProviderNotConfigured();
  return make();
}

export type OrderRow = { id: string; user_id: string; status: string; grand_total: number | string; expires_at: string | null; stock_state: string };
export type AttemptRow = { order_id: string; gateway: string; gateway_ref: string; amount: number | string; status: string };

export interface PaymentDeps {
  getOrder(id: string): Promise<OrderRow | null>;
  getAttempt(gateway: string, ref: string): Promise<AttemptRow | null>;
  /** service-role RPCs */
  recordAttempt(orderId: string, gateway: string, ref: string): Promise<void>;
  settleAttempt(gateway: string, ref: string, status: "verified" | "failed" | "cancelled" | "review"): Promise<void>;
  confirmPaid(orderId: string, gateway: string, ref: string, amountIrr: number): Promise<void>; // throws when the order can not accept the payment
  now(): number;
}

export type Out = { status: number; body: Record<string, unknown> };
const fail = (status: number, code: string): Out => ({ status, body: { ok: false, code } });

export async function handleInitiate(
  deps: PaymentDeps, provider: () => PaymentProvider, input: { userId: string | null; orderId: unknown; callbackBase: string },
): Promise<Out> {
  if (!input.userId) return fail(401, "NOT_AUTHENTICATED");
  if (typeof input.orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.orderId)) return fail(400, "BAD_ORDER_ID");
  const order = await deps.getOrder(input.orderId);
  if (!order || order.user_id !== input.userId) return fail(404, "ORDER_NOT_FOUND"); // same answer for "not yours"
  if (order.status !== "pending_payment" || order.stock_state !== "reserved") return fail(409, "ORDER_NOT_PAYABLE");
  if (order.expires_at && Date.parse(order.expires_at) <= deps.now()) return fail(409, "ORDER_EXPIRED");
  const amount = Number(order.grand_total);
  if (!Number.isSafeInteger(amount) || amount <= 0) return fail(409, "ORDER_NOT_PAYABLE");
  let p: PaymentProvider;
  try { p = provider(); } catch (e) { if (e instanceof ProviderNotConfigured) return fail(503, e.code); throw e; }
  const started = await p.initiate({ orderId: order.id, amountIrr: amount, callbackUrl: `${input.callbackBase}?order=${order.id}`, description: `SETCHI ${order.id}` });
  await deps.recordAttempt(order.id, p.name, started.ref); // amount comes from the order inside the database function
  return { status: 200, body: { ok: true, redirectUrl: started.redirectUrl } };
}

/** `query` is whatever the provider appended to the callback URL; it only identifies the attempt, never decides the outcome. */
export async function handleCallback(
  deps: PaymentDeps, provider: () => PaymentProvider, input: { gateway: string; ref: unknown; query: Record<string, string> },
): Promise<Out> {
  if (typeof input.ref !== "string" || input.ref.length < 4 || input.ref.length > 200) return fail(400, "BAD_REFERENCE");
  const attempt = await deps.getAttempt(input.gateway, input.ref);
  if (!attempt) return fail(404, "UNKNOWN_ATTEMPT");
  if (attempt.status !== "initiated") return { status: 200, body: { ok: true, status: attempt.status, replay: true } }; // idempotent
  let p: PaymentProvider;
  try { p = provider(); } catch (e) { if (e instanceof ProviderNotConfigured) return fail(503, e.code); throw e; }
  const amount = Number(attempt.amount);
  const result = await p.verify({ ref: input.ref, amountIrr: amount, query: input.query });
  if (result.status !== "verified") {
    await deps.settleAttempt(input.gateway, input.ref, result.status);
    return { status: 200, body: { ok: true, status: result.status } };
  }
  try {
    await deps.confirmPaid(attempt.order_id, input.gateway, input.ref, amount);
  } catch {
    // money was received but the order can no longer take it (expired / cancelled / mismatch): keep it visible for a human
    await deps.settleAttempt(input.gateway, input.ref, "review");
    return { status: 200, body: { ok: true, status: "review" } };
  }
  await deps.settleAttempt(input.gateway, input.ref, "verified");
  return { status: 200, body: { ok: true, status: "verified" } };
}
