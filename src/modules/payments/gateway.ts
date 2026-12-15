/**
 * Payment gateway boundary (SERVER-SIDE code: Edge Function / server runtime only).
 *
 * Rules enforced here, independent of any provider:
 *  - the amount and the order come from OUR database (payment_attempts), never from the callback request;
 *  - the provider is asked to verify the transaction before anything is marked paid;
 *  - a browser redirect / callback query string alone never marks an order paid;
 *  - replays are idempotent (a settled attempt is returned as is; confirm_order_paid is idempotent per gateway_ref).
 *
 * No concrete provider is implemented: `loadGatewayConfig` reports "unconfigured" until credentials exist,
 * and `settlePayment` refuses to run without a real `PaymentGateway`.
 */
/**
 * What the PROVIDER says about a transaction, obtained by a server-to-server call.
 *  - paid:     the provider confirms a successful payment.
 *  - failed / cancelled: the provider says the transaction ended unsuccessfully. Only trusted as FINAL when the
 *    gateway declares `authoritativeFailure` (its inquiry API really distinguishes "failed" from "not paid yet").
 *  - not_paid: no successful payment is known (yet). Never final: the customer may still be paying, or the provider
 *    simply cannot tell failure from "not yet".
 */
export type GatewayVerification =
  | { state: "paid"; gatewayRef: string; paidAmountIrr: number }
  | { state: "failed"; reason?: string }
  | { state: "cancelled"; reason?: string }
  | { state: "not_paid"; reason?: string };

export interface PaymentGateway {
  readonly name: string;
  /** true only if `verify` can authoritatively report failure/cancellation (not merely "no payment found") */
  readonly authoritativeFailure: boolean;
  /** Asks the provider about the transaction identified by `ref`. Must be a server-to-server call. */
  verify(ref: string, expectedAmountIrr: number): Promise<GatewayVerification>;
}

export type GatewayConfig = { configured: true; name: string } | { configured: false; reason: string };

/** Reads the provider settings from SERVER environment variables (never NEXT_PUBLIC_*). */
export function loadGatewayConfig(env: Record<string, string | undefined>): GatewayConfig {
  const name = env.PAYMENT_GATEWAY?.trim();
  if (!name) return { configured: false, reason: "PAYMENT_GATEWAY is not set" };
  if (!env.PAYMENT_MERCHANT_ID?.trim()) return { configured: false, reason: "PAYMENT_MERCHANT_ID is not set" };
  if (!env.PAYMENT_CALLBACK_SECRET?.trim()) return { configured: false, reason: "PAYMENT_CALLBACK_SECRET is not set" };
  return { configured: true, name };
}

export type PaymentAttempt = { orderId: string; gateway: string; gatewayRef: string; amountIrr: number; status: string };

/** Persistence used by settlePayment; implemented with the service-role Supabase client (see MIGRATION_GUIDE.md). */
export interface PaymentStore {
  getAttempt(gateway: string, ref: string): Promise<PaymentAttempt | null>;
  /** Only an 'initiated' attempt can be settled; settled attempts never change. */
  settleAttempt(gateway: string, ref: string, status: "verified" | "failed" | "cancelled" | "review"): Promise<void>;
  /**
   * calls public.confirm_order_paid(order, gateway, gatewayRef, amount). Resolves "not_payable" when the database
   * refuses because the order expired / was cancelled (the provider DID take the money); any other failure throws.
   */
  confirmOrderPaid(orderId: string, gateway: string, gatewayRef: string, amountIrr: number): Promise<"confirmed" | "not_payable">;
}

export type SettleResult =
  | { outcome: "paid" | "already_paid" }
  | { outcome: "failed" | "cancelled" | "unknown_reference" | "pending" }
  /** money was received but the order could not be completed: attempt is 'review' (refund / manual resolution) */
  | { outcome: "needs_review"; detail: string };

/**
 * Settles ONE payment attempt. The request that triggers this (browser redirect, provider callback, a poller) is
 * only a TRIGGER: it carries no verdict. Every unsettled attempt is decided by asking the provider, so
 *  - a forged "success" cannot mark anything paid,
 *  - a forged or premature "failed/cancelled" cannot finalise a payment that really succeeded,
 *  - the amount always comes from our own payment_attempts row.
 * Anything the provider cannot state authoritatively stays 'initiated' (pending) and can be retried.
 */
export async function settlePayment(
  deps: { gateway: PaymentGateway; store: PaymentStore },
  input: { ref: string }
): Promise<SettleResult> {
  const { gateway, store } = deps;
  const attempt = await store.getAttempt(gateway.name, input.ref);
  if (!attempt) return { outcome: "unknown_reference" };
  if (attempt.status === "verified") return { outcome: "already_paid" }; // replay: no provider call, no second payment
  if (attempt.status === "failed" || attempt.status === "cancelled") return { outcome: attempt.status };
  if (attempt.status === "review") return { outcome: "needs_review", detail: "already flagged for manual review" };

  let v: GatewayVerification;
  try {
    v = await gateway.verify(input.ref, attempt.amountIrr);
  } catch {
    return { outcome: "pending" }; // provider timeout/outage: nothing changes, retry later
  }

  if (v.state === "not_paid") return { outcome: "pending" };
  if (v.state === "failed" || v.state === "cancelled") {
    if (!gateway.authoritativeFailure) return { outcome: "pending" }; // this provider cannot tell failure from "not yet"
    await store.settleAttempt(gateway.name, input.ref, v.state);
    return { outcome: v.state };
  }

  // v.state === "paid"
  if (v.paidAmountIrr !== attempt.amountIrr) {
    await store.settleAttempt(gateway.name, input.ref, "review");
    return { outcome: "needs_review", detail: `provider reports ${v.paidAmountIrr}, expected ${attempt.amountIrr}` };
  }
  // Order first, attempt second: if the second step fails, a retry re-runs this (confirm_order_paid is idempotent).
  const r = await store.confirmOrderPaid(attempt.orderId, gateway.name, v.gatewayRef, attempt.amountIrr);
  if (r === "not_payable") {
    await store.settleAttempt(gateway.name, input.ref, "review");
    return { outcome: "needs_review", detail: "payment confirmed by the provider but the order expired or was cancelled" };
  }
  await store.settleAttempt(gateway.name, input.ref, "verified");
  return { outcome: "paid" };
}
