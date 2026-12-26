// Supabase Edge Function (Deno). Deploy: supabase functions deploy payment-initiate
// Secrets (Supabase dashboard / `supabase secrets set`, NEVER in the frontend or GitHub Pages build):
//   SUPABASE_SERVICE_ROLE_KEY (injected by Supabase), PAYMENT_PROVIDER, provider credentials, PAYMENT_CALLBACK_BASE (https URL of payment-callback)
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleInitiate, type OrderRow } from "../_shared/payment-core.ts";
import { adapters } from "../_shared/adapters.ts";
import { resolveProvider } from "../_shared/payment-core.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response> | Response): void };
const cors = { "access-control-allow-origin": Deno.env.get("ALLOWED_ORIGIN") ?? "", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, code: "METHOD_NOT_ALLOWED" });
  const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
  const { data: u } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
  const body = await req.json().catch(() => ({}));
  const out = await handleInitiate({
    getOrder: async (id) => ((await admin.from("orders").select("id,user_id,status,grand_total,expires_at,stock_state").eq("id", id).maybeSingle()).data as OrderRow | null),
    getAttempt: async () => null,
    recordAttempt: async (o, g, r) => { const { error } = await admin.rpc("record_payment_attempt", { p_order_id: o, p_gateway: g, p_gateway_ref: r }); if (error) throw new Error(error.message); },
    settleAttempt: async () => {}, confirmPaid: async () => {}, now: () => Date.now(),
  }, () => resolveProvider(Deno.env.get("PAYMENT_PROVIDER"), adapters), { userId: u.user?.id ?? null, orderId: body.order_id, callbackBase: Deno.env.get("PAYMENT_CALLBACK_BASE") ?? "" });
  return json(out.status, out.body);
});
