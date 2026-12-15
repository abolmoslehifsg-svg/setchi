-- Money columns -> bigint, order columns for server-side checkout. Safe to re-run.
-- Order: 20261212, 20261213, THIS, then rls.sql, then commerce.sql (both are re-runnable).
-- ALTER ... TYPE bigint never loses data (widening). It rewrites the tables, so run in a quiet period.
begin;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());

alter table public.product_variants alter column price type bigint, alter column compare_at_price type bigint;
alter table public.orders
  alter column subtotal type bigint, alter column shipping_total type bigint,
  alter column discount_total type bigint, alter column grand_total type bigint;
alter table public.seller_orders
  alter column items_subtotal type bigint, alter column shipping_fee type bigint,
  alter column commission_amount type bigint, alter column seller_net type bigint;
alter table public.order_items alter column unit_price type bigint, alter column line_total type bigint;
alter table public.payments alter column amount type bigint;
alter table public.refunds alter column amount type bigint;
alter table public.settlements alter column amount type bigint;
alter table public.commissions alter column amount type bigint;

-- amounts must stay inside JavaScript's safe integer range (PostgREST returns bigint as a JSON number)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'product_variants_price_safe') then
    alter table public.product_variants add constraint product_variants_price_safe check (price between 0 and 9007199254740991);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_amounts_safe') then
    alter table public.orders add constraint orders_amounts_safe check (
      subtotal between 0 and 9007199254740991 and shipping_total between 0 and 9007199254740991
      and discount_total between 0 and 9007199254740991 and grand_total between 0 and 9007199254740991);
  end if;
end $$;

alter table public.orders
  add column if not exists order_code text,
  add column if not exists idempotency_key text,
  add column if not exists expires_at timestamptz,
  add column if not exists stock_state text not null default 'none';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_stock_state_check') then
    alter table public.orders add constraint orders_stock_state_check check (stock_state in ('none', 'reserved', 'committed', 'released'));
  end if;
end $$;

-- existing orders get a display code derived from their id (unique, stable); they hold no reservation
update public.orders set order_code = 'ST-' || upper(substr(replace(id::text, '-', ''), 1, 10)) where order_code is null;
create unique index if not exists orders_order_code_key on public.orders(order_code);
create unique index if not exists orders_user_idempotency_key on public.orders(user_id, idempotency_key) where idempotency_key is not null;
create unique index if not exists payments_gateway_ref_key on public.payments(gateway, gateway_ref) where gateway_ref is not null;
do $$
begin
  if exists (select 1 from public.shipments group by seller_order_id having count(*) > 1) then
    raise exception 'shipments has several rows for one seller_order; merge them, then re-run';
  end if;
end $$;
create unique index if not exists shipments_seller_order_key on public.shipments(seller_order_id);

insert into public.app_migrations (name) values ('20261214_money_bigint_orders') on conflict do nothing;
commit;
