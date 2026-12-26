import type { PaymentProvider } from "./payment-core.ts";

/**
 * Registered payment providers, keyed by the PAYMENT_PROVIDER secret. INTENTIONALLY EMPTY: no live provider credentials exist
 * for this project, so no live integration was written or tested. To add one, implement `PaymentProvider` (initiate + a
 * server-to-server verify) and register it here — see docs/PAYMENT_INTEGRATION.md. Until then the Edge Functions answer
 * 503 PROVIDER_NOT_CONFIGURED and no order can become "paid".
 */
export const adapters: Record<string, () => PaymentProvider> = {};
