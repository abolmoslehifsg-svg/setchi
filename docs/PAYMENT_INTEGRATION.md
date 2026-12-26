# Payment integration (status: boundary implemented, NO live provider, live verification PENDING)

## Why Edge Functions
The site is a static export; there is no Next server. The trusted payment boundary is therefore two Supabase Edge Functions that hold the `service_role` key **only in Supabase's environment** (never in `src`, `out` or any `NEXT_PUBLIC_*` variable).

| Function | Auth | Purpose |
|---|---|---|
| `payment-initiate` | user JWT required | Loads the order server-side, checks ownership (404 otherwise), `pending_payment` + reserved stock + not expired, takes the **amount from the order (never from the client)**, calls the provider adapter, stores a `payment_attempts` row via `record_payment_attempt`, returns the provider's redirect URL. |
| `payment-callback` | deployed with `--no-verify-jwt` (the provider calls it) | Finds the attempt by `(gateway, ref)`; a non-`initiated` attempt is an idempotent replay; otherwise **calls the provider's verify API server-to-server** — the query string / browser redirect is never trusted. Verified ⇒ `confirm_order_paid` (stock consumed once, ledger posted, commission rows) then `settle_payment_attempt('verified')`; confirm failure ⇒ attempt becomes `review` for the finance dashboard; not verified ⇒ `failed`. |

Idempotency/duplicates are enforced twice: in the function (attempt state) and in the database (`unique(gateway, gateway_ref)`, immutable double-entry ledger, `confirm_order_paid` idempotent per order). `admin_reconcile()` (wraps `reconcile_ledger()`) reports: paid orders without a payment journal, non-zero order-liability balances, attempts stuck in `review`, verified attempts whose order is not paid, and payment amounts that differ from the order total.

## What an operator must supply
1. A provider adapter in `supabase/functions/_shared/adapters.ts` implementing `PaymentProvider` (`initiate`, `verify`) from `payment-core.ts` for the chosen Iranian gateway (merchant API docs required). **None is registered**, so both functions answer 503 `PROVIDER_NOT_CONFIGURED`; no payment can succeed and none is faked.
2. Secrets (set with `supabase secrets set`, never committed): `PAYMENT_PROVIDER`, provider merchant credentials, `PAYMENT_CALLBACK_BASE` (public URL of `payment-callback`), `SHOP_RETURN_URL`, `ALLOWED_ORIGIN`. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase.
3. Deploy (after migrations 20261229→20261233 on a backed-up staging project):
   `supabase functions deploy payment-initiate` and `supabase functions deploy payment-callback --no-verify-jwt`.
4. Checkout UI: call `payment-initiate` with the order id and redirect to the returned URL. **The "paid" state shown to the customer must come from the order row in the database, not from the redirect.** (The cart page does not call the gateway yet because no adapter exists.)

## Test checklist once credentials exist (all PENDING — none run)
sandbox payment success; user cancels; amount tampering in the redirect; duplicate callback; callback for unknown ref; callback with a verified result but an expired/cancelled order (must end in `review`); concurrent callbacks; reconciliation shows no issues; refund flow end-to-end (approved refunds still require a manual payout and a `refunded` status that the app does not set today).

## Local evidence
`supabase/tests/payment-core.test.ts` (12 tests, fake provider inside the test only) and `supabase/tests/commerce-admin.test.ts` (payment-moving functions are not executable by anon/authenticated/seller/admin). These are not provider or real-Supabase verification.
