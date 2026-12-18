-- SETCHI commerce functions: trusted order creation, stock reservation, seller fulfilment.
-- Apply AFTER schema.sql and rls.sql. Idempotent (create or replace).
--
-- Money: every amount here is IRR (rial) bigint. The browser never sends a price or a total.
-- Stock: inventory.reserved is the only reservation counter; it is changed ONLY by the functions below
--        (the trigger at the bottom rejects direct changes from API roles).
-- Not included on purpose: payment gateway, refunds, settlements (no fake implementations).

-- ---------- settings ----------
create table if not exists public.platform_settings (
  key text primary key,
  value_bigint bigint not null check (value_bigint >= 0)
);
-- shipping fee charged ONCE per seller shipment (not per item), in IRR
insert into public.platform_settings (key, value_bigint) values ('shipping_fee_per_seller_irr', 0)
  on conflict (key) do nothing;
insert into public.platform_settings (key, value_bigint) values ('order_reservation_minutes', 30)
  on conflict (key) do nothing;

alter table public.platform_settings enable row level security;
drop policy if exists platform_settings_read on public.platform_settings;
drop policy if exists platform_settings_admin on public.platform_settings;
create policy platform_settings_read on public.platform_settings for select using (true);
create policy platform_settings_admin on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------- helpers ----------
create or replace function public.new_order_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  code text := '';
  i int;
begin
  for i in 1..10 loop
    code := code || substr(alphabet, 1 + floor(random() * 32)::int, 1);
  end loop;
  return 'ST-' || code;
end;
$$;
revoke all on function public.new_order_code() from public, anon, authenticated;

-- true for calls made by API roles (PostgREST); false for service role / SQL editor / scheduler
-- Uses the `role` setting PostgREST applies per request; unlike current_user it is NOT changed by security definer.
create or replace function public.is_api_caller()
returns boolean language sql stable as $$
  select coalesce(current_setting('role', true), '') in ('anon', 'authenticated');
$$;

-- ---------- Iranian mobile normalisation (same contract as src/lib/phone.ts) ----------
-- Accepts 09xxxxxxxxx, +989..., 00989..., 989... with Persian/Arabic digits and common separators.
-- Returns the canonical local form 09xxxxxxxxx, or NULL. Structural check only (no repeated-digit heuristics).
create or replace function public.normalize_iran_mobile(p text)
returns text language sql immutable set search_path = pg_catalog as $$
  select case
    when s ~ '^\+989[0-9]{9}$' then '0' || substr(s, 4)
    when s ~ '^00989[0-9]{9}$' then '0' || substr(s, 5)
    when s ~ '^989[0-9]{9}$' then '0' || substr(s, 3)
    when s ~ '^09[0-9]{9}$' then s
  end
  from (select regexp_replace(
          translate(coalesce(p, ''), U&'\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669', '01234567890123456789'),
          '[\s\-.()\u00a0\u200c\u200e\u200f]', '', 'g') as s) t
$$;

-- ---------- create_order ----------
-- p_items: [{"variant_id": "<uuid>", "quantity": 2}, ...]   (prices/totals are NEVER read from the client)
-- p_address: {"full_name","phone","city","address_line", ...} (stored as a snapshot)
-- p_idempotency_key: REQUIRED (non-null, non-blank, <= 100 chars). The same key from the same user with the same
--   payload returns the same order (safe retries); the same key with a different payload is rejected.
-- Old signature had `default null` on p_note/p_idempotency_key; PostgreSQL cannot remove defaults with CREATE OR REPLACE.
drop function if exists public.create_order(jsonb, jsonb, text, text);
create function public.create_order(
  p_address jsonb, p_items jsonb, p_note text, p_idempotency_key text
)
returns table (order_id uuid, order_code text, subtotal bigint, shipping_total bigint, grand_total bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  existing public.orders%rowtype;
  new_id uuid := gen_random_uuid();
  code text;
  ship_fee bigint;
  hold_minutes bigint;
  n_found int;
  r record;
  so record;
  attempts int := 0;
  sub bigint := 0;
  ship bigint := 0;
  mobile text;
  req_hash text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles p where p.id = uid and not coalesce(p.is_banned, false)) then
    raise exception 'profile missing or banned' using errcode = '42501';
  end if;

  -- The key is mandatory: without it a client retry could create a second order.
  if p_idempotency_key is null or p_idempotency_key !~ '\S' then -- btrim() would only strip spaces, not tabs/newlines
    raise exception 'IDEMPOTENCY_KEY_REQUIRED' using errcode = '22023';
  end if;
  if length(p_idempotency_key) > 100 then raise exception 'idempotency key too long' using errcode = '22023'; end if;
  -- Serialise requests that share (user, key). Without this, two overlapping requests both pass the lookup below,
  -- and the loser dies on the unique index instead of receiving the winner's order.
  --  * Scope: transaction-level advisory lock on hash('create_order:<user>:<key>') -> a different user or a different
  --    key hashes elsewhere and never waits. The lock is released at commit/rollback, so a crashed or timed-out
  --    request cannot leave it held.
  --  * Collisions: hashtextextended is 64-bit. A collision between two unrelated (user, key) pairs only makes them
  --    wait for each other briefly; correctness never depends on the hash because the lookup below is by exact
  --    (user_id, key) and the unique index is kept as the last line of defence.
  --  * Order: this is the FIRST lock a request takes (before any inventory row lock), and no code path holding an
  --    inventory/order lock ever waits for this lock, so it cannot take part in a deadlock cycle.
  --  * The waiter's lookup runs after the lock is granted, i.e. as a new statement under READ COMMITTED (PostgREST's
  --    default), so it sees the winner's committed order.
  perform pg_advisory_xact_lock(hashtextextended('create_order:' || uid::text || ':' || p_idempotency_key, 0));

  if jsonb_typeof(p_address) is distinct from 'object'
     or coalesce(btrim(p_address->>'full_name'), '') = ''
     or coalesce(btrim(p_address->>'city'), '') = ''
     or coalesce(btrim(p_address->>'address_line'), '') = '' then
    raise exception 'address needs full_name, phone, city and address_line' using errcode = '22023';
  end if;
  mobile := public.normalize_iran_mobile(p_address->>'phone');
  if mobile is null then
    raise exception 'invalid mobile number' using errcode = '22023';
  end if;
  p_address := jsonb_set(p_address, '{phone}', to_jsonb(mobile));
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'items must be an array of 1..50 entries' using errcode = '22023';
  end if;

  -- validate the requested lines, then aggregate duplicates of one variant
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where not coalesce(
      jsonb_typeof(e) = 'object'
      and (e->>'quantity') ~ '^[0-9]{1,3}$'
      and (e->>'variant_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false)
  ) then
    raise exception 'invalid item: variant_id must be a uuid and quantity a whole number' using errcode = '22023';
  end if;
  drop table if exists pg_temp._lines;
  drop table if exists pg_temp._priced;
  create temp table _lines on commit drop as
  select (e->>'variant_id')::uuid as variant_id, sum((e->>'quantity')::int)::int as qty
  from jsonb_array_elements(p_items) e
  group by 1;
  if exists (select 1 from _lines where qty < 1 or qty > 10) then
    raise exception 'quantity per variant must be between 1 and 10' using errcode = '22023';
  end if;

  -- Request fingerprint: sha256 of a canonical document built from the EFFECTIVE, already validated and normalised
  -- inputs only: address (phone normalised, name/city/address trimmed), note (trimmed, empty = null) and the
  -- aggregated lines sorted by variant. Not included: prices/totals (always computed here, and a retry after a price
  -- change must still find its order), timestamps, trace ids. jsonb text output is canonical (keys are ordered), so
  -- the client's JSON key order cannot change the hash. Only the hash is stored, never the payload.
  req_hash := encode(sha256(convert_to(jsonb_build_object(
      'v', 1,
      'address', jsonb_set(jsonb_set(jsonb_set(p_address, '{full_name}', to_jsonb(btrim(p_address->>'full_name'))),
                                     '{city}', to_jsonb(btrim(p_address->>'city'))),
                           '{address_line}', to_jsonb(btrim(p_address->>'address_line'))),
      'note', to_jsonb(nullif(btrim(p_note), '')),
      'items', (select jsonb_agg(jsonb_build_object('variant_id', variant_id, 'quantity', qty) order by variant_id) from _lines)
    )::text, 'UTF8')), 'hex');

  -- Existing order for this (user, key)? Same payload -> same order. Different payload -> reject, change nothing.
  -- Orders created before request_hash existed (NULL) keep the old behaviour: returned as is.
  select * into existing from public.orders o where o.user_id = uid and o.idempotency_key = p_idempotency_key;
  if found then
    if existing.request_hash is not null and existing.request_hash <> req_hash then
      raise exception 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' using errcode = 'P0409';
    end if;
    return query select existing.id, existing.order_code, existing.subtotal, existing.shipping_total, existing.grand_total;
    return;
  end if;

  -- lock inventory rows in a fixed order (no deadlocks) and validate everything against DB truth
  create temp table _priced on commit drop as
  select l.variant_id, l.qty, v.price as unit_price, v.size, v.color, p.title_fa, p.seller_id,
         s.commission_pct, i.quantity - i.reserved as available
  from _lines l
  join public.product_variants v on v.id = l.variant_id
  join public.products p on p.id = v.product_id
  join public.sellers s on s.id = p.seller_id
  join public.inventory i on i.variant_id = v.id
  where v.is_active and v.price > 0 and p.status = 'active' and s.status = 'approved'
  order by l.variant_id;

  select count(*) into n_found from _priced;
  if n_found <> (select count(*) from _lines) then
    raise exception 'one or more items are unavailable' using errcode = 'P0002';
  end if;
  perform 1 from public.inventory i join _priced x on x.variant_id = i.variant_id order by i.variant_id for update of i;
  if exists (
    select 1 from _priced x join public.inventory i on i.variant_id = x.variant_id
    where i.quantity - i.reserved < x.qty
  ) then
    raise exception 'insufficient stock' using errcode = 'P0001';
  end if;

  select coalesce((select value_bigint from public.platform_settings where key = 'shipping_fee_per_seller_irr'), 0) into ship_fee;
  select coalesce((select value_bigint from public.platform_settings where key = 'order_reservation_minutes'), 30) into hold_minutes;

  loop
    code := public.new_order_code();
    exit when not exists (select 1 from public.orders o where o.order_code = code);
    attempts := attempts + 1;
    if attempts > 10 then raise exception 'could not allocate an order code'; end if;
  end loop;

  select coalesce(sum(unit_price * qty), 0) into sub from _priced;
  select ship_fee * count(distinct seller_id) into ship from _priced;

  insert into public.orders (id, user_id, status, address_snapshot, subtotal, shipping_total, discount_total, grand_total,
                             currency, note, order_code, idempotency_key, request_hash, expires_at, stock_state)
  values (new_id, uid, 'pending_payment', p_address, sub, ship, 0, sub + ship, 'IRR', nullif(btrim(p_note), ''), code,
          p_idempotency_key, req_hash, now() + make_interval(mins => hold_minutes::int), 'reserved');

  for so in select distinct seller_id, max(commission_pct) as pct from _priced group by seller_id loop
    declare
      so_id uuid := gen_random_uuid();
      so_sub bigint;
      so_comm bigint;
    begin
      select sum(unit_price * qty), sum(round(unit_price * qty * commission_pct / 100.0))::bigint
        into so_sub, so_comm from _priced where seller_id = so.seller_id;
      insert into public.seller_orders (id, order_id, seller_id, status, items_subtotal, shipping_fee,
                                        commission_pct, commission_amount, seller_net)
      values (so_id, new_id, so.seller_id, 'pending', so_sub, ship_fee, so.pct, so_comm, so_sub - so_comm);
      insert into public.order_items (order_id, seller_order_id, variant_id, product_title_fa, size, color,
                                      unit_price, quantity, line_total)
      select new_id, so_id, variant_id, title_fa, size, color, unit_price, qty, unit_price * qty
      from _priced where seller_id = so.seller_id;
    end;
  end loop;

  update public.inventory i set reserved = i.reserved + x.qty, updated_at = now()
  from _priced x where i.variant_id = x.variant_id;

  return query select new_id, code, sub, ship, sub + ship;
end;
$$;

-- ---------- reservation lifecycle ----------
-- Releases the reservation of ONE order (caller must hold the order row lock). Idempotent.
create or replace function public._release_reservation(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.inventory i set reserved = greatest(0, i.reserved - t.qty), updated_at = now()
  from (select variant_id, sum(quantity)::int as qty from public.order_items where order_id = p_order group by variant_id) t
  where i.variant_id = t.variant_id;
  update public.orders set stock_state = 'released', updated_at = now() where id = p_order;
end;
$$;
revoke all on function public._release_reservation(uuid) from public, anon, authenticated;

create or replace function public.cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found' using errcode = 'P0002'; end if;
  if not (public.is_admin() or (o.user_id = auth.uid() and auth.uid() is not null)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if o.status = 'cancelled' then return; end if;             -- idempotent
  if o.status <> 'pending_payment' then
    raise exception 'only unpaid orders can be cancelled here (paid orders need a refund)' using errcode = '22023';
  end if;
  if o.stock_state = 'reserved' then perform public._release_reservation(o.id); end if;
  update public.orders set status = 'cancelled', updated_at = now() where id = o.id;
  update public.seller_orders set status = 'cancelled' where order_id = o.id;
end;
$$;

-- Releases every unpaid order whose hold has expired. Admin / service role / scheduler only.
create or replace function public.expire_pending_orders()
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if public.is_api_caller() and not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  for r in select id from public.orders
           where status = 'pending_payment' and stock_state = 'reserved' and expires_at < now()
           order by id for update skip locked loop
    perform public._release_reservation(r.id);
    update public.orders set status = 'cancelled', updated_at = now() where id = r.id;
    update public.seller_orders set status = 'cancelled' where order_id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Server-side payment confirmation. NOT callable by browsers: it is the hook for a verified gateway callback
-- (Edge Function with the service role). Idempotent per (gateway, gateway_ref).
create or replace function public.confirm_order_paid(p_order_id uuid, p_gateway text, p_gateway_ref text, p_amount bigint)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if public.is_api_caller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_gateway, '') = '' or coalesce(p_gateway_ref, '') = '' then
    raise exception 'gateway and gateway_ref are required' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.payments where gateway = p_gateway and gateway_ref = p_gateway_ref) then return; end if; -- replayed callback
  if o.status <> 'pending_payment' then raise exception 'order is %, cannot be paid', o.status using errcode = '22023'; end if;
  -- Time-based, NOT sweeper-based: an order past its hold is not payable even if expire_pending_orders has not run yet.
  -- (Its reservation may already be reusable by the sweeper at any moment.) The gateway layer records such a payment
  -- as 'review' so that the money received is not lost silently.
  if o.expires_at is not null and o.expires_at < now() then raise exception 'order expired' using errcode = '22023'; end if;
  if p_amount <> o.grand_total then raise exception 'paid amount % does not match order total %', p_amount, o.grand_total using errcode = '22023'; end if;
  if o.stock_state <> 'reserved' then raise exception 'reservation is %, cannot commit stock', o.stock_state using errcode = '22023'; end if;

  insert into public.payments (order_id, status, amount, gateway, gateway_ref, paid_at)
  values (o.id, 'paid', p_amount, p_gateway, p_gateway_ref, now());
  update public.inventory i set quantity = i.quantity - t.qty, reserved = i.reserved - t.qty, updated_at = now()
  from (select variant_id, sum(quantity)::int as qty from public.order_items where order_id = o.id group by variant_id) t
  where i.variant_id = t.variant_id;
  update public.orders set status = 'paid', stock_state = 'committed', updated_at = now() where id = o.id;
  perform public._post_payment_journal(o.id, 'payment:' || p_gateway || ':' || p_gateway_ref);
end;
$$;

-- ---------- seller fulfilment (ownership enforced in the database) ----------
create or replace function public._seller_order_for_caller(p_seller_order_id uuid)
returns public.seller_orders language plpgsql security definer set search_path = public as $$
declare so public.seller_orders%rowtype;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into so from public.seller_orders where id = p_seller_order_id for update;
  if not found or not public.owns_seller(so.seller_id) then
    raise exception 'seller order not found' using errcode = 'P0002'; -- same error for "not yours": no information leak
  end if;
  if not exists (select 1 from public.sellers s where s.id = so.seller_id and s.status = 'approved')
     or not public.is_not_banned() then
    raise exception 'seller is not active' using errcode = '42501';
  end if;
  return so;
end;
$$;
revoke all on function public._seller_order_for_caller(uuid) from public, anon, authenticated;

-- Allowed seller moves: pending->accepted|cancelled (only after payment), accepted->preparing.
-- Shipping goes through seller_ship_order (needs a tracking code); delivery is confirmed by logistics/admin.
create or replace function public.seller_set_order_status(p_seller_order_id uuid, p_new_status public.seller_order_status)
returns void language plpgsql security definer set search_path = public as $$
declare so public.seller_orders%rowtype; parent public.orders%rowtype;
begin
  so := public._seller_order_for_caller(p_seller_order_id);
  select * into parent from public.orders where id = so.order_id;
  if parent.status not in ('paid', 'processing', 'partially_shipped') then
    raise exception 'order is not paid yet' using errcode = '22023';
  end if;
  if so.status = p_new_status then return; end if; -- idempotent
  if not (
       (so.status = 'pending'  and p_new_status = 'accepted')
    or (so.status = 'accepted' and p_new_status = 'preparing')
  ) then
    raise exception 'transition % -> % is not allowed for sellers', so.status, p_new_status using errcode = '22023';
  end if;
  update public.seller_orders set status = p_new_status where id = so.id;
  if parent.status = 'paid' then update public.orders set status = 'processing', updated_at = now() where id = parent.id; end if;
end;
$$;

create or replace function public.seller_ship_order(p_seller_order_id uuid, p_carrier text, p_tracking_code text)
returns void language plpgsql security definer set search_path = public as $$
declare so public.seller_orders%rowtype; unshipped int;
begin
  so := public._seller_order_for_caller(p_seller_order_id);
  if coalesce(btrim(p_carrier), '') = '' or coalesce(btrim(p_tracking_code), '') = '' then
    raise exception 'carrier and tracking_code are required' using errcode = '22023';
  end if;
  if so.status = 'shipped' then return; end if; -- idempotent
  if so.status <> 'preparing' then raise exception 'only orders in preparing can be shipped' using errcode = '22023'; end if;
  insert into public.shipments (seller_order_id, status, carrier, tracking_code, shipped_at)
  values (so.id, 'shipped', btrim(p_carrier), btrim(p_tracking_code), now())
  on conflict (seller_order_id) do update
    set status = 'shipped', carrier = excluded.carrier, tracking_code = excluded.tracking_code, shipped_at = now();
  update public.seller_orders set status = 'shipped' where id = so.id;
  select count(*) into unshipped from public.seller_orders where order_id = so.order_id and status not in ('shipped', 'delivered', 'cancelled');
  update public.orders set status = case when unshipped = 0 then 'shipped'::public.order_status else 'partially_shipped'::public.order_status end,
                           updated_at = now()
  where id = so.order_id and status in ('processing', 'partially_shipped', 'paid');
end;
$$;

-- ---------- inventory protection ----------
-- Sellers may edit the stock (quantity) of their own variants. They can never: touch the reservation counter, delete a stock
-- row, re-point a stock row to another variant, or lower quantity below what is reserved (that would oversell paid/pending
-- orders). Nobody (not even a service role) may delete a row that still has reservations.
create or replace function public.inventory_guard_reserved()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated'); -- inside our security-definer functions current_user is the owner
begin
  if tg_op = 'DELETE' then
    if old.reserved > 0 then
      raise exception 'stock with active reservations can not be deleted' using errcode = '23503';
    end if;
    -- pg_trigger_depth() = 1: a direct DELETE. A cascade from deleting an (unused) variant runs one level deeper and is allowed.
    if api and pg_trigger_depth() = 1 then
      raise exception 'stock rows can not be deleted through the API; deactivate the variant instead' using errcode = '42501';
    end if;
    return old;
  end if;
  if api then
    if tg_op = 'INSERT' and new.reserved <> 0 then
      raise exception 'reserved is managed by the order functions' using errcode = '42501';
    elsif tg_op = 'UPDATE' then
      if new.variant_id is distinct from old.variant_id then
        raise exception 'variant_id of a stock row is immutable' using errcode = '42501';
      end if;
      if new.reserved is distinct from old.reserved then
        raise exception 'reserved is managed by the order functions' using errcode = '42501';
      end if;
    end if;
    if new.quantity < new.reserved then
      raise exception 'quantity can not be lower than the reserved amount' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists inventory_guard_reserved on public.inventory;
create trigger inventory_guard_reserved before insert or update or delete on public.inventory
  for each row execute function public.inventory_guard_reserved();

-- Free (zero-priced) products are not supported: money flows (payment attempts, ledger) require positive amounts.
-- NOT VALID = enforced for every new/changed row without failing on legacy rows.
alter table public.product_variants drop constraint if exists product_variants_price_check;
alter table public.product_variants drop constraint if exists product_variants_price_positive;
alter table public.product_variants add constraint product_variants_price_positive
  check (price between 1 and 9007199254740991) not valid;
alter table public.order_items drop constraint if exists order_items_unit_price_positive;
alter table public.order_items add constraint order_items_unit_price_positive check (unit_price > 0) not valid;

-- ---------- payment attempts (gateway initiation records; written by the server only) ----------
create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  gateway text not null check (btrim(gateway) <> ''),
  gateway_ref text not null check (btrim(gateway_ref) <> ''),   -- authority / token issued by the provider
  amount bigint not null check (amount > 0 and amount <= 9007199254740991),
  status text not null default 'initiated' check (status in ('initiated','verified','failed','cancelled','review')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (gateway, gateway_ref)
);
-- upgrade path: tables created by the previous version only knew 4 statuses
alter table public.payment_attempts drop constraint if exists payment_attempts_status_check;
alter table public.payment_attempts add constraint payment_attempts_status_check
  check (status in ('initiated','verified','failed','cancelled','review'));
-- 'review' = the provider confirmed a payment but the order could not be completed (expired / wrong amount):
-- money was received, a human must refund or resolve it. It is final for the attempt and never touches stock.
alter table public.payment_attempts enable row level security;
drop policy if exists payment_attempts_owner_read on public.payment_attempts;
create policy payment_attempts_owner_read on public.payment_attempts for select
  using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

-- The amount is ALWAYS the order total from the database; the order must still be payable (unpaid, reserved, not expired).
create or replace function public.record_payment_attempt(p_order_id uuid, p_gateway text, p_gateway_ref text)
returns bigint language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  if public.is_api_caller() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found' using errcode = 'P0002'; end if;
  if o.status <> 'pending_payment' or o.stock_state <> 'reserved' or o.expires_at < now() then
    raise exception 'order is not payable' using errcode = '22023';
  end if;
  insert into public.payment_attempts (order_id, gateway, gateway_ref, amount) values (o.id, p_gateway, p_gateway_ref, o.grand_total);
  return o.grand_total;
end;
$$;

create or replace function public.settle_payment_attempt(p_gateway text, p_gateway_ref text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.is_api_caller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('verified','failed','cancelled','review') then raise exception 'bad status' using errcode = '22023'; end if;
  update public.payment_attempts set status = p_status, settled_at = now()
   where gateway = p_gateway and gateway_ref = p_gateway_ref and status = 'initiated';  -- a settled attempt never changes
end;
$$;

-- ---------- immutable double-entry ledger ----------
-- Every money movement is a JOURNAL: >= 2 lines, sum(debit) = sum(credit). Lines are append-only (no UPDATE/DELETE/TRUNCATE,
-- not even for the service role); corrections are new, opposite journals. A journal key makes posting idempotent.
create table if not exists public.ledger_entries (
  id bigint generated always as identity primary key,
  journal_id uuid not null,
  journal_key text not null,                 -- e.g. 'payment:<gateway>:<ref>'; identical for all lines of one journal
  entry_type text not null check (entry_type in ('payment_received','seller_payable','platform_commission','shipping_payable','refund','settlement_paid')),
  account text not null check (account in ('gateway_clearing','order_liability','seller_payable','platform_revenue','shipping_payable','refunds_payable','settlement_cash')),
  direction text not null check (direction in ('debit','credit')),
  amount bigint not null check (amount > 0 and amount <= 9007199254740991),
  currency text not null default 'IRR' check (currency = 'IRR'),
  order_id uuid references public.orders(id),
  seller_order_id uuid references public.seller_orders(id),
  seller_id uuid references public.sellers(id),
  created_at timestamptz not null default now(),
  check (order_id is not null or seller_id is not null)   -- every movement traces to an order or a seller (settlement)
);
create index if not exists ledger_entries_journal_idx on public.ledger_entries (journal_key);
create index if not exists ledger_entries_order_idx on public.ledger_entries (order_id);
alter table public.ledger_entries enable row level security;
drop policy if exists ledger_admin_read on public.ledger_entries;
create policy ledger_admin_read on public.ledger_entries for select using (public.is_admin());

create or replace function public._ledger_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'ledger entries are immutable (post a reversing journal instead)' using errcode = '42501';
end;
$$;
drop trigger if exists ledger_no_update on public.ledger_entries;
create trigger ledger_no_update before update or delete on public.ledger_entries for each row execute function public._ledger_immutable();
drop trigger if exists ledger_no_truncate on public.ledger_entries;
create trigger ledger_no_truncate before truncate on public.ledger_entries for each statement execute function public._ledger_immutable();

-- p_lines: [{"account","direction","amount","entry_type","order_id"?,"seller_order_id"?,"seller_id"?}, ...]
-- Returns true when posted, false when the key was already posted (idempotent replay).
create or replace function public.post_journal(p_key text, p_lines jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare jid uuid := gen_random_uuid(); d bigint; c bigint;
begin
  if public.is_api_caller() then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_key, '') = '' then raise exception 'journal key required' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  if exists (select 1 from public.ledger_entries where journal_key = p_key) then return false; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'a journal needs at least two lines' using errcode = '22023';
  end if;
  select coalesce(sum((e->>'amount')::bigint) filter (where e->>'direction' = 'debit'), 0),
         coalesce(sum((e->>'amount')::bigint) filter (where e->>'direction' = 'credit'), 0)
    into d, c from jsonb_array_elements(p_lines) e;
  if d <> c then raise exception 'journal is unbalanced: debit % credit %', d, c using errcode = '22023'; end if;
  insert into public.ledger_entries (journal_id, journal_key, entry_type, account, direction, amount, order_id, seller_order_id, seller_id)
  select jid, p_key, e->>'entry_type', e->>'account', e->>'direction', (e->>'amount')::bigint,
         nullif(e->>'order_id', '')::uuid, nullif(e->>'seller_order_id', '')::uuid, nullif(e->>'seller_id', '')::uuid
  from jsonb_array_elements(p_lines) e;
  return true;
end;
$$;

-- Journal for a payment that was just confirmed (called by confirm_order_paid in the same transaction).
create or replace function public._post_payment_journal(p_order uuid, p_key text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; lines jsonb := '[]'::jsonb; so record;
begin
  select * into o from public.orders where id = p_order;
  lines := lines || jsonb_build_array(
    jsonb_build_object('entry_type','payment_received','account','gateway_clearing','direction','debit','amount',o.grand_total,'order_id',o.id),
    jsonb_build_object('entry_type','payment_received','account','order_liability','direction','credit','amount',o.grand_total,'order_id',o.id));
  for so in select * from public.seller_orders where order_id = o.id loop
    if so.seller_net > 0 then lines := lines || jsonb_build_array(
      jsonb_build_object('entry_type','seller_payable','account','order_liability','direction','debit','amount',so.seller_net,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id),
      jsonb_build_object('entry_type','seller_payable','account','seller_payable','direction','credit','amount',so.seller_net,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id)); end if;
    if so.commission_amount > 0 then lines := lines || jsonb_build_array(
      jsonb_build_object('entry_type','platform_commission','account','order_liability','direction','debit','amount',so.commission_amount,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id),
      jsonb_build_object('entry_type','platform_commission','account','platform_revenue','direction','credit','amount',so.commission_amount,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id)); end if;
    if so.shipping_fee > 0 then lines := lines || jsonb_build_array(
      jsonb_build_object('entry_type','shipping_payable','account','order_liability','direction','debit','amount',so.shipping_fee,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id),
      jsonb_build_object('entry_type','shipping_payable','account','shipping_payable','direction','credit','amount',so.shipping_fee,'order_id',o.id,'seller_order_id',so.id,'seller_id',so.seller_id)); end if;
  end loop;
  perform public.post_journal(p_key, lines);
end;
$$;

-- Reconciliation: returns one row per discrepancy (empty = consistent). Read-only; run it from the scheduler or by hand.
--  * paid orders without a payment journal
--  * order_liability that is not fully distributed (should net to 0 for a fully posted paid order)
--  * payments whose amount differs from the order total
create or replace function public.reconcile_ledger()
returns table (kind text, order_id uuid, detail text) language sql stable security definer set search_path = public as $$
  select 'missing_payment_journal', o.id, 'paid order has no ledger entries'
    from public.orders o
   where o.status in ('paid','processing','partially_shipped','shipped','delivered')
     and not exists (select 1 from public.ledger_entries l where l.order_id = o.id and l.entry_type = 'payment_received')
  union all
  select 'liability_not_zero', l.order_id, 'order_liability balance = ' || sum(case when l.direction = 'credit' then l.amount else -l.amount end)
    from public.ledger_entries l where l.account = 'order_liability' and l.order_id is not null
   group by l.order_id
  having sum(case when l.direction = 'credit' then l.amount else -l.amount end) <> 0
  union all
  select 'payment_needs_review', a.order_id, 'provider confirmed ' || a.amount || ' (' || a.gateway || ':' || a.gateway_ref || ') but the order was not completed'
    from public.payment_attempts a where a.status = 'review'
  union all
  select 'verified_attempt_order_not_paid', a.order_id, 'attempt ' || a.gateway_ref || ' is verified but the order is ' || o.status
    from public.payment_attempts a join public.orders o on o.id = a.order_id
   where a.status = 'verified' and o.status not in ('paid','processing','partially_shipped','shipped','delivered','refunded','partially_refunded')
  union all
  select 'payment_amount_mismatch', p.order_id, 'payment ' || p.amount || ' vs order ' || o.grand_total
    from public.payments p join public.orders o on o.id = p.order_id
   where p.status = 'paid' and p.amount <> o.grand_total
$$;

-- ---------- scheduled execution + run log ----------
create table if not exists public.job_runs (
  id bigint generated always as identity primary key,
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  affected int,
  error text
);
alter table public.job_runs enable row level security;
drop policy if exists job_runs_admin_read on public.job_runs;
create policy job_runs_admin_read on public.job_runs for select using (public.is_admin());

-- Entry point for the scheduler (pg_cron / service role). Never raises: a failure is recorded in job_runs
-- (ok = false, error = message) and the next tick simply retries, because expiry is idempotent.
-- Returns the number of orders released, or NULL when the run failed.
create or replace function public.run_expire_pending_orders()
returns int language plpgsql security definer set search_path = public as $$
declare run_id bigint; n int;
begin
  if public.is_api_caller() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.job_runs (job) values ('expire_pending_orders') returning id into run_id;
  begin
    n := public.expire_pending_orders();
    update public.job_runs set finished_at = now(), ok = true, affected = n where id = run_id;
    return n;
  exception when others then
    update public.job_runs set finished_at = now(), ok = false, error = left(sqlerrm, 500) where id = run_id;
    return null;
  end;
end;
$$;

-- ---------- grants ----------
revoke all on function public.create_order(jsonb, jsonb, text, text) from public, anon;
grant execute on function public.create_order(jsonb, jsonb, text, text) to authenticated;
revoke all on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;
revoke all on function public.expire_pending_orders() from public, anon;
grant execute on function public.expire_pending_orders() to authenticated; -- admin check inside; scheduler uses the service role
revoke all on function public.confirm_order_paid(uuid, text, text, bigint) from public, anon, authenticated;
revoke all on function public.seller_set_order_status(uuid, public.seller_order_status) from public, anon;
grant execute on function public.seller_set_order_status(uuid, public.seller_order_status) to authenticated;
revoke all on function public.seller_ship_order(uuid, text, text) from public, anon;
grant execute on function public.seller_ship_order(uuid, text, text) to authenticated;
revoke all on function public.run_expire_pending_orders() from public, anon, authenticated;
revoke all on function public.record_payment_attempt(uuid, text, text) from public, anon, authenticated;
revoke all on function public.settle_payment_attempt(text, text, text) from public, anon, authenticated;
-- table privileges: server-written tables are read-only for API roles (RLS decides which rows)
revoke all on public.job_runs from anon, authenticated;
grant select on public.job_runs to authenticated; -- rows are visible to admins only (policy above)
revoke all on public.payment_attempts from anon, authenticated;
grant select on public.payment_attempts to authenticated;
revoke all on function public.post_journal(text, jsonb) from public, anon, authenticated;
revoke all on function public._post_payment_journal(uuid, text) from public, anon, authenticated;
revoke all on function public.reconcile_ledger() from public, anon, authenticated;
revoke all on public.ledger_entries from anon, authenticated;
grant select on public.ledger_entries to authenticated;

-- ---------- SECURITY DEFINER hardening ----------
-- `search_path = public` alone still lets pg_temp shadow relations; every definer function must pin `public, pg_temp`.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;
