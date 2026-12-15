-- Contract fixes for databases created from an earlier schema.sql. Safe to re-run.
-- Order: updated rls.sql -> this file -> 20261213_seller_registration.sql
-- Runs as one script; if any step raises, NOTHING from this file is applied (single transaction below).
begin;
create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());

-- 1) One shop per user. Fails loudly (not silently) if duplicates already exist.
do $$
begin
  if exists (select 1 from public.sellers group by owner_id having count(*) > 1) then
    raise exception 'sellers has users with more than one shop; merge/delete duplicates, then re-run';
  end if;
end $$;
create unique index if not exists sellers_owner_id_key on public.sellers(owner_id);

-- 2) Default commission = 12 (matches MARKETPLACE.defaultCommissionPct and the sellers_insert_own policy).
--    Existing sellers keep the rate they already have.
alter table public.sellers alter column commission_pct set default 12;

-- 3) Currency IRT -> IRR.
--    Amounts are NOT converted automatically: a wrong x10 (or a missed one) silently corrupts money,
--    and the old schema never recorded which unit the integers were really in.
--    * No legacy rows: only the default + constraint change.
--    * Rows still labelled something other than IRR: the script stops, unless you opt in explicitly
--      with   set setchi.convert_irt_to_irr = 'yes';   (same SQL-editor session, before running this file)
--      Opt-in means: you confirmed the stored amounts are TOMAN. Then orders + order_items + seller_orders
--      + payments + refunds of those orders are converted together (x10) with an overflow check.
--      settlements/products have no per-row unit and are never touched; the script stops if settlements exist.
do $$
declare
  legacy int;
  other int;
  opt_in boolean := coalesce(current_setting('setchi.convert_irt_to_irr', true), '') = 'yes';
  limit_int constant bigint := 2147483647;
begin
  select count(*) filter (where currency = 'IRT'), count(*) filter (where currency not in ('IRT', 'IRR'))
    into legacy, other from public.orders;

  if other > 0 then
    raise exception 'orders contains % rows with a currency other than IRT/IRR; fix them manually first', other;
  end if;

  if legacy > 0 then
    if not opt_in then
      raise exception 'orders has % rows in IRT. Verify their amounts are toman, then run: set setchi.convert_irt_to_irr = ''yes''; and re-run this file. Nothing was changed.', legacy;
    end if;
    if exists (select 1 from public.settlements) then
      raise exception 'settlements has rows (no unit column). Convert them by hand together with orders, then re-run';
    end if;
    if exists (
      select 1 from public.orders o where o.currency = 'IRT'
        and greatest(o.subtotal, o.shipping_total, o.discount_total, o.grand_total)::bigint * 10 > limit_int
    ) or exists (
      select 1 from public.order_items i join public.orders o on o.id = i.order_id
       where o.currency = 'IRT' and greatest(i.unit_price, i.line_total)::bigint * 10 > limit_int
    ) or exists (
      select 1 from public.seller_orders so join public.orders o on o.id = so.order_id
       where o.currency = 'IRT'
         and greatest(so.items_subtotal, so.shipping_fee, so.commission_amount, so.seller_net)::bigint * 10 > limit_int
    ) or exists (
      select 1 from public.payments p join public.orders o on o.id = p.order_id
       where o.currency = 'IRT' and p.amount::bigint * 10 > limit_int
    ) or exists (
      select 1 from public.refunds r join public.orders o on o.id = r.order_id
       where o.currency = 'IRT' and r.amount::bigint * 10 > limit_int
    ) then
      raise exception 'x10 would overflow integer columns; widen the money columns to bigint first (not done by this file)';
    end if;

    update public.order_items i set unit_price = unit_price * 10, line_total = line_total * 10
      from public.orders o where o.id = i.order_id and o.currency = 'IRT';
    update public.seller_orders so set items_subtotal = items_subtotal * 10, shipping_fee = shipping_fee * 10,
        commission_amount = commission_amount * 10, seller_net = seller_net * 10
      from public.orders o where o.id = so.order_id and o.currency = 'IRT';
    update public.payments p set amount = amount * 10
      from public.orders o where o.id = p.order_id and o.currency = 'IRT';
    update public.refunds r set amount = amount * 10
      from public.orders o where o.id = r.order_id and o.currency = 'IRT';
    alter table public.orders drop constraint if exists orders_currency_irr;
    update public.orders set subtotal = subtotal * 10, shipping_total = shipping_total * 10,
        discount_total = discount_total * 10, grand_total = grand_total * 10, currency = 'IRR'
      where currency = 'IRT';
  end if;
end $$;

alter table public.orders alter column currency set default 'IRR';
alter table public.orders drop constraint if exists orders_currency_irr;
alter table public.orders add constraint orders_currency_irr check (currency = 'IRR');

insert into public.app_migrations (name) values ('20261212_contract_fixes') on conflict do nothing;
commit;
