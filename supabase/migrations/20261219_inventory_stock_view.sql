-- Phase 9: stop exposing inventory.quantity / inventory.reserved to customers.
-- Customers (anon + authenticated) get ONLY the sellable amount through a narrow view; the table itself is readable
-- by the owning seller and admins only. create_order / reservation functions are SECURITY DEFINER and are unchanged.
-- Additive and re-runnable. Requires schema.sql + rls.sql (helper functions is_admin / owns_seller).

-- 1) the narrow, filtered view. Owner-privileged on purpose (security_invoker = false): it must read the table
--    that customers can no longer read. It exposes ONLY (variant_id, product_id, available) and ONLY for variants a
--    customer may buy: active variant of an active product of an approved seller.
create or replace view public.storefront_stock with (security_invoker = false) as
select i.variant_id,
       v.product_id,
       greatest(0, i.quantity - i.reserved) as available
from public.inventory i
join public.product_variants v on v.id = i.variant_id
join public.products p on p.id = v.product_id
join public.sellers s on s.id = p.seller_id
where v.is_active and p.status = 'active' and s.status = 'approved';

revoke all on public.storefront_stock from public, anon, authenticated;
grant select on public.storefront_stock to anon, authenticated;

-- 2) inventory rows: owner of the shop or admin only (the former "active product" branch is what leaked the counters)
drop policy if exists inventory_read on public.inventory;
create policy inventory_read on public.inventory
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.owns_seller(p.seller_id)
    )
  );

-- 3) the public anon role never needs the table at all
revoke all on public.inventory from anon;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261219_inventory_stock_view') on conflict do nothing;
