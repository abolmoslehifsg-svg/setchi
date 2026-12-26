-- 20261233 — wardrobe + saved addresses (customer-owned), admin order/finance/logistics RPCs, refund requests.
-- Additive, re-runnable. Requires 20261231 (admin_audit_log) and 20261232. Money is IRR bigint everywhere.
-- NOT included on purpose: moving money. confirm_order_paid / record_payment_attempt / settle_payment_attempt stay
-- service-role only (called by the payment Edge Functions); nothing here marks a payment or a refund as paid.

-- ======================= wardrobe (items + saved combos + prefs) =======================
alter table public.wardrobe_items add column if not exists updated_at timestamptz not null default now();
alter table public.wardrobe_items drop constraint if exists wardrobe_items_shape;
alter table public.wardrobe_items add constraint wardrobe_items_shape check (
  category ~ '^[a-z]{3,20}$'
  and (image_url is null or (image_url ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$' and split_part(image_url, '/', 1) = user_id::text))
  and octet_length(coalesce(meta, '{}'::jsonb)::text) <= 4000
) not valid;  -- enforced for every new/changed row; legacy rows (if any) are not rejected retroactively

create or replace function public.wardrobe_items_limit() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.wardrobe_items where user_id = new.user_id) >= 300 then
    raise exception 'wardrobe limit reached (300 items)' using errcode = '53400';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists wardrobe_items_limit on public.wardrobe_items;
create trigger wardrobe_items_limit before insert or update on public.wardrobe_items for each row execute function public.wardrobe_items_limit();
create index if not exists wardrobe_items_user_idx on public.wardrobe_items (user_id, created_at desc);

create table if not exists public.user_wardrobe_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  outfits jsonb not null default '[]'::jsonb check (jsonb_typeof(outfits) = 'array' and octet_length(outfits::text) <= 200000),
  prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object' and octet_length(prefs::text) <= 10000),
  updated_at timestamptz not null default now()
);
alter table public.user_wardrobe_state enable row level security;
drop policy if exists wardrobe_state_own on public.user_wardrobe_state;
create policy wardrobe_state_own on public.user_wardrobe_state for all
  using (user_id = auth.uid() and public.is_not_banned()) with check (user_id = auth.uid() and public.is_not_banned());
revoke all on public.user_wardrobe_state from anon, authenticated;
grant select, insert, update on public.user_wardrobe_state to authenticated;

-- Private bucket: objects '<user id>/<item uuid>.<jpg|png|webp>', owner-only, 5 MB. (style-photos stays untouched: it only allows '<uid>/photo'.)
do $do$ begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found: bucket wardrobe-photos and its policies were NOT created';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('wardrobe-photos', 'wardrobe-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
  drop policy if exists wardrobe_photos_own_select on storage.objects;
  drop policy if exists wardrobe_photos_own_insert on storage.objects;
  drop policy if exists wardrobe_photos_own_update on storage.objects;
  drop policy if exists wardrobe_photos_own_delete on storage.objects;
  create policy wardrobe_photos_own_select on storage.objects for select to authenticated
    using (bucket_id = 'wardrobe-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'));
  create policy wardrobe_photos_own_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'wardrobe-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'));
  create policy wardrobe_photos_own_update on storage.objects for update to authenticated
    using (bucket_id = 'wardrobe-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'))
    with check (bucket_id = 'wardrobe-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'));
  create policy wardrobe_photos_own_delete on storage.objects for delete to authenticated
    using (bucket_id = 'wardrobe-photos' and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$'));
end $do$;

-- ======================= saved addresses =======================
create or replace function public.addresses_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.addresses where user_id = new.user_id) >= 10 then
    raise exception 'address limit reached (10)' using errcode = '53400';
  end if;
  if new.phone !~ '^09[0-9]{9}$' then raise exception 'invalid mobile number' using errcode = '23514'; end if;
  if length(btrim(new.address_line)) < 5 or length(new.address_line) > 500 or length(btrim(new.city)) < 2 then
    raise exception 'invalid address' using errcode = '23514';
  end if;
  if new.is_default then  -- exactly one default per user
    update public.addresses set is_default = false where user_id = new.user_id and id <> new.id and is_default;
  end if;
  return new;
end $$;
drop trigger if exists addresses_guard on public.addresses;
create trigger addresses_guard before insert or update on public.addresses for each row execute function public.addresses_guard();

-- ======================= refunds: customer request + admin decision (status only; paying is a provider action) =======================
alter table public.refunds drop constraint if exists refunds_status_check;
alter table public.refunds add constraint refunds_status_check check (status in ('requested','approved','rejected','refunded')) not valid;
alter table public.refunds drop constraint if exists refunds_amount_positive;
alter table public.refunds add constraint refunds_amount_positive check (amount > 0 and amount <= 9007199254740991) not valid;

create or replace function public.request_refund(p_order_id uuid, p_amount bigint, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orders%rowtype; open_sum bigint; rid uuid;
begin
  if auth.uid() is null or not public.is_not_banned() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.user_id <> auth.uid() then raise exception 'order not found' using errcode = 'P0002'; end if;
  if o.status::text not in ('paid','processing','partially_shipped','shipped','delivered','partially_refunded') then
    raise exception 'order is not eligible for a refund' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid amount' using errcode = '22023'; end if;
  if coalesce(btrim(p_reason), '') = '' or length(p_reason) > 1000 then raise exception 'reason required (max 1000 chars)' using errcode = '22023'; end if;
  select coalesce(sum(amount), 0) into open_sum from public.refunds where order_id = o.id and status in ('requested','approved','refunded');
  if open_sum + p_amount > o.grand_total then raise exception 'refund exceeds the order total' using errcode = '22023'; end if;
  insert into public.refunds (order_id, status, amount, reason) values (o.id, 'requested', p_amount, btrim(p_reason)) returning id into rid;
  return rid;
end $$;

create or replace function public.my_refunds() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'order_id', r.order_id, 'status', r.status, 'amount', r.amount, 'reason', r.reason, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
  from public.refunds r join public.orders o on o.id = r.order_id where o.user_id = auth.uid();
$$;

create or replace function public.admin_list_refunds(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return coalesce((select jsonb_agg(x) from (
    select r.id, r.order_id, o.order_code, r.status, r.amount, r.reason, r.created_at
    from public.refunds r join public.orders o on o.id = r.order_id
    where p_status is null or r.status = p_status order by r.created_at desc limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.admin_decide_refund(p_id uuid, p_decision text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); r public.refunds%rowtype;
begin
  if p_decision not in ('approved','rejected') then raise exception 'decision must be approved or rejected' using errcode = '22023'; end if;
  select * into r from public.refunds where id = p_id for update;
  if not found then raise exception 'refund not found' using errcode = 'P0002'; end if;
  if r.status <> 'requested' then raise exception 'refund already % (final)', r.status using errcode = '22023'; end if;
  update public.refunds set status = p_decision where id = r.id;
  insert into public.admin_audit_log (actor, action, target, detail)
    values (uid, 'refund_' || p_decision, r.id::text, jsonb_build_object('order_id', r.order_id, 'amount', r.amount));
  return jsonb_build_object('id', r.id, 'status', p_decision);
end $$;

-- ======================= orders: admin detail / cancel =======================
create or replace function public.admin_order_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.orders%rowtype;
begin
  perform public._cms_guard();
  select * into o from public.orders where id = p_id;
  if not found then raise exception 'order not found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_code', o.order_code, 'status', o.status, 'stock_state', o.stock_state, 'subtotal', o.subtotal,
      'shipping_total', o.shipping_total, 'grand_total', o.grand_total, 'created_at', o.created_at, 'expires_at', o.expires_at,
      'address', o.address_snapshot),
    'items', coalesce((select jsonb_agg(jsonb_build_object('title', i.product_title_fa, 'size', i.size, 'color', i.color, 'quantity', i.quantity, 'line_total', i.line_total)) from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'seller_orders', coalesce((select jsonb_agg(jsonb_build_object('id', so.id, 'seller', s.shop_name, 'status', so.status, 'items_subtotal', so.items_subtotal, 'commission_amount', so.commission_amount, 'seller_net', so.seller_net,
        'shipment', (select jsonb_build_object('status', sh.status, 'carrier', sh.carrier, 'tracking_code', sh.tracking_code, 'shipped_at', sh.shipped_at, 'delivered_at', sh.delivered_at) from public.shipments sh where sh.seller_order_id = so.id)))
      from public.seller_orders so join public.sellers s on s.id = so.seller_id where so.order_id = o.id), '[]'::jsonb),
    'payment_attempts', coalesce((select jsonb_agg(jsonb_build_object('gateway', a.gateway, 'status', a.status, 'amount', a.amount, 'created_at', a.created_at, 'settled_at', a.settled_at) order by a.created_at) from public.payment_attempts a where a.order_id = o.id), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'amount', r.amount, 'reason', r.reason)) from public.refunds r where r.order_id = o.id), '[]'::jsonb));
end $$;

create or replace function public.admin_cancel_order(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); st text;
begin
  perform public.cancel_order(p_id);  -- own rules: only unpaid orders; releases the stock reservation; idempotent
  select status::text into st from public.orders where id = p_id;
  insert into public.admin_audit_log (actor, action, target, detail) values (uid, 'order_cancel', p_id::text, jsonb_build_object('status', st));
  return jsonb_build_object('id', p_id, 'status', st);
end $$;

-- ======================= logistics =======================
create or replace function public.admin_list_shipments(p_status text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare total bigint;
begin
  perform public._cms_guard();
  select count(*) into total from public.seller_orders so where so.status::text in ('accepted','preparing','shipped','delivered') and (p_status is null or so.status::text = p_status);
  return jsonb_build_object('total', total, 'rows', coalesce((select jsonb_agg(x) from (
    select so.id as seller_order_id, o.id as order_id, o.order_code, s.shop_name, so.status, sh.carrier, sh.tracking_code, sh.shipped_at, sh.delivered_at, o.created_at
    from public.seller_orders so join public.orders o on o.id = so.order_id join public.sellers s on s.id = so.seller_id
    left join public.shipments sh on sh.seller_order_id = so.id
    where so.status::text in ('accepted','preparing','shipped','delivered') and (p_status is null or so.status::text = p_status)
    order by o.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x), '[]'::jsonb));
end $$;

-- Delivery confirmation (the seller flow stops at 'shipped'): shipment + seller order + parent order stay in step.
create or replace function public.admin_confirm_delivery(p_seller_order_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); so public.seller_orders%rowtype; open_cnt int; ord text;
begin
  select * into so from public.seller_orders where id = p_seller_order_id for update;
  if not found then raise exception 'seller order not found' using errcode = 'P0002'; end if;
  if so.status = 'delivered' then return jsonb_build_object('id', so.id, 'status', 'delivered'); end if; -- idempotent
  if so.status <> 'shipped' then raise exception 'only shipped orders can be confirmed as delivered' using errcode = '22023'; end if;
  update public.shipments set status = 'delivered', delivered_at = now() where seller_order_id = so.id;
  update public.seller_orders set status = 'delivered' where id = so.id;
  select count(*) into open_cnt from public.seller_orders where order_id = so.order_id and status not in ('delivered','cancelled');
  if open_cnt = 0 then update public.orders set status = 'delivered', updated_at = now() where id = so.order_id and status in ('shipped','partially_shipped','processing'); end if;
  select status::text into ord from public.orders where id = so.order_id;
  insert into public.admin_audit_log (actor, action, target, detail) values (uid, 'delivery_confirmed', so.id::text, jsonb_build_object('order_status', ord));
  return jsonb_build_object('id', so.id, 'status', 'delivered', 'order_status', ord);
end $$;

create or replace function public.admin_update_tracking(p_seller_order_id uuid, p_carrier text, p_tracking_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard();
begin
  if coalesce(btrim(p_carrier), '') = '' or coalesce(btrim(p_tracking_code), '') = '' or length(p_carrier) > 80 or length(p_tracking_code) > 80 then
    raise exception 'carrier and tracking_code are required (max 80 chars)' using errcode = '22023';
  end if;
  update public.shipments set carrier = btrim(p_carrier), tracking_code = btrim(p_tracking_code)
   where seller_order_id = p_seller_order_id and status = 'shipped';
  if not found then raise exception 'no shipped shipment for this seller order' using errcode = 'P0002'; end if;
  insert into public.admin_audit_log (actor, action, target, detail) values (uid, 'tracking_updated', p_seller_order_id::text, '{}'::jsonb);
  return jsonb_build_object('id', p_seller_order_id);
end $$;

-- Customer-facing tracking: the caller's own orders only.
create or replace function public.my_order_tracking(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('seller', s.shop_name, 'status', so.status, 'carrier', sh.carrier, 'tracking_code', sh.tracking_code, 'shipped_at', sh.shipped_at, 'delivered_at', sh.delivered_at)), '[]'::jsonb)
  from public.orders o join public.seller_orders so on so.order_id = o.id join public.sellers s on s.id = so.seller_id
  left join public.shipments sh on sh.seller_order_id = so.id
  where o.id = p_order_id and o.user_id = auth.uid();
$$;

-- ======================= finance (read-only views over the ledger / payment tables) =======================
create or replace function public.admin_finance_summary() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return jsonb_build_object(
    'payments', jsonb_build_object(
      'verified_count', (select count(*) from public.payment_attempts where status = 'verified'),
      'verified_irr', coalesce((select sum(amount) from public.payment_attempts where status = 'verified'), 0),
      'pending_count', (select count(*) from public.payment_attempts where status = 'initiated'),
      'failed_count', (select count(*) from public.payment_attempts where status in ('failed','cancelled')),
      'review_count', (select count(*) from public.payment_attempts where status = 'review')),
    'revenue_irr', coalesce((select sum(grand_total) from public.orders where status::text in ('paid','processing','partially_shipped','shipped','delivered','partially_refunded')), 0),
    'commission_irr', coalesce((select sum(so.commission_amount) from public.seller_orders so join public.orders o on o.id = so.order_id where o.status::text in ('paid','processing','partially_shipped','shipped','delivered','partially_refunded') and so.status::text <> 'cancelled'), 0),
    'seller_payable_irr', coalesce((select sum(so.seller_net) from public.seller_orders so join public.orders o on o.id = so.order_id where o.status::text in ('paid','processing','partially_shipped','shipped','delivered','partially_refunded') and so.status::text <> 'cancelled'), 0),
    'refunds', jsonb_build_object(
      'requested_count', (select count(*) from public.refunds where status = 'requested'),
      'requested_irr', coalesce((select sum(amount) from public.refunds where status = 'requested'), 0),
      'approved_irr', coalesce((select sum(amount) from public.refunds where status = 'approved'), 0),
      'refunded_irr', coalesce((select sum(amount) from public.refunds where status = 'refunded'), 0)),
    'settlements', jsonb_build_object(
      'requested_irr', coalesce((select sum(amount) from public.settlements where status = 'requested'), 0),
      'paid_irr', coalesce((select sum(amount) from public.settlements where status = 'paid'), 0)),
    'ledger_issues', (select count(*) from public.reconcile_ledger()));
end $$;

create or replace function public.admin_list_payment_attempts(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return coalesce((select jsonb_agg(x) from (
    select a.id, a.order_id, o.order_code, a.gateway, a.status, a.amount, a.created_at, a.settled_at
    from public.payment_attempts a join public.orders o on o.id = a.order_id
    where p_status is null or a.status = p_status order by a.created_at desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.admin_list_settlements() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return coalesce((select jsonb_agg(x) from (
    select st.id, s.shop_name, st.amount, st.status, st.period_start, st.period_end, st.paid_at, st.created_at
    from public.settlements st join public.sellers s on s.id = st.seller_id order by st.created_at desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.admin_reconcile() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'order_id', order_id, 'detail', detail)) from public.reconcile_ledger()), '[]'::jsonb);
end $$;

-- ======================= grants =======================
revoke all on function public.wardrobe_items_limit(), public.addresses_guard() from public, anon, authenticated;
revoke all on function public.request_refund(uuid, bigint, text), public.my_refunds(), public.my_order_tracking(uuid) from public, anon;
grant execute on function public.request_refund(uuid, bigint, text), public.my_refunds(), public.my_order_tracking(uuid) to authenticated;
revoke all on function public.admin_list_refunds(text), public.admin_decide_refund(uuid, text), public.admin_order_detail(uuid), public.admin_cancel_order(uuid),
  public.admin_list_shipments(text, int, int), public.admin_confirm_delivery(uuid), public.admin_update_tracking(uuid, text, text),
  public.admin_finance_summary(), public.admin_list_payment_attempts(text), public.admin_list_settlements(), public.admin_reconcile() from public, anon;
grant execute on function public.admin_list_refunds(text), public.admin_decide_refund(uuid, text), public.admin_order_detail(uuid), public.admin_cancel_order(uuid),
  public.admin_list_shipments(text, int, int), public.admin_confirm_delivery(uuid), public.admin_update_tracking(uuid, text, text),
  public.admin_finance_summary(), public.admin_list_payment_attempts(text), public.admin_list_settlements(), public.admin_reconcile() to authenticated;

insert into public.app_migrations (name) values ('20261233_commerce_admin_wardrobe') on conflict do nothing;
