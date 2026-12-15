-- Phase 8 corrective RLS: a customer must only see ACTIVE variants (and their stock) of active products.
-- Before this, product_variants_read / inventory_read exposed deactivated variants of an active product.
-- Minimal change: only the two SELECT policies; owners and admins keep full read access. Safe to re-run.
drop policy if exists product_variants_read on public.product_variants;
create policy product_variants_read on public.product_variants
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (public.owns_seller(p.seller_id) or (p.status = 'active' and product_variants.is_active))
    )
  );

drop policy if exists inventory_read on public.inventory;
create policy inventory_read on public.inventory
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id
        and (public.owns_seller(p.seller_id) or (p.status = 'active' and v.is_active))
    )
  );

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261218_storefront_read_policies') on conflict do nothing;
