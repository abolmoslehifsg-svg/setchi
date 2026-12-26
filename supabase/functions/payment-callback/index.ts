// Supabase Edge Function (Deno). Deploy WITHOUT JWT verification (the provider calls it): supabase functions deploy payment-callback --no-verify-jwt
// Authenticity does not come from a header: the outcome is decided only by the provider's server-to-server verify() call.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleCallback, resolveProvider, type AttemptRow } from "../_shared/payment-core.ts";
import { adapters } from "../_shared/adapters.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response> | Response): void };

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const query: Record<string, string> = {};
  url.searchParams.forEach((v, k) => { query[k] = v; });
  const gateway = Deno.env.get("PAYMENT_PROVIDER") ?? "";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const rpc = async (fn: string, args: Record<string, unknown>) => { const { error } = await admin.rpc(fn, args); if (error) throw new Error(error.message); };
  const out = await handleCallback({
    getOrder: async () => null,
    getAttempt: async (g, ref) => ((await admin.from("payment_attempts").select("order_id,gateway,gateway_ref,amount,status").eq("gateway", g).eq("gateway_ref", ref).maybeSingle()).data as AttemptRow | null),
    recordAttempt: async () => {},
    settleAttempt: (g, ref, s) => rpc("settle_payment_attempt", { p_gateway: g, p_gateway_ref: ref, p_status: s }),
    confirmPaid: (o, g, ref, a) => rpc("confirm_order_paid", { p_order_id: o, p_gateway: g, p_gateway_ref: ref, p_amount: a }),
    now: () => Date.now(),
  }, () => resolveProvider(gateway, adapters), { gateway, ref: query.authority ?? query.ref ?? query.token, query });
  // the customer's browser lands here: send it back to the shop; the order page shows the status read from the database
  const back = Deno.env.get("SHOP_RETURN_URL");
  return back && req.method === "GET" ? Response.redirect(`${back}?status=${encodeURIComponent(String(out.body.status ?? "error"))}`, 303) : new Response(JSON.stringify(out.body), { status: out.status, headers: { "content-type": "application/json" } });
});
