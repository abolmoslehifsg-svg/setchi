-- Row Level Security for SETCHI marketplace
-- Never allow self-escalation of roles, self-approval of sellers, or self-publish of products.

alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.sellers enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.inventory enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.seller_orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.wardrobe_items enable row level security;
alter table public.wishlists enable row level security;
alter table public.notifications enable row level security;
alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.shipments enable row level security;
alter table public.refunds enable row level security;
alter table public.settlements enable row level security;
alter table public.commissions enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role in ('admin','super_admin') from public.profiles where id = auth.uid()),
    false
  );
$$;

create or replace function public.owns_seller(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.sellers where id = sid and owner_id = auth.uid());
$$;

create or replace function public.seller_is_approved(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.sellers
    where id = sid and owner_id = auth.uid() and status = 'approved'
  );
$$;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles
  for update
  using (id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      id = auth.uid()
      and role = (select p.role from public.profiles p where p.id = auth.uid())
      and coalesce(is_banned, false) = coalesce((select p.is_banned from public.profiles p where p.id = auth.uid()), false)
    )
  );

drop policy if exists addresses_all_own on public.addresses;
create policy addresses_all_own on public.addresses
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists sellers_read_approved on public.sellers;
drop policy if exists sellers_insert_own on public.sellers;
drop policy if exists sellers_update_own on public.sellers;
create policy sellers_read_approved on public.sellers
  for select using (status = 'approved' or owner_id = auth.uid() or public.is_admin());
create policy sellers_insert_own on public.sellers
  for insert with check (
    owner_id = auth.uid()
    and status = 'pending'
  );
create policy sellers_update_own on public.sellers
  for update
  using (owner_id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      owner_id = auth.uid()
      and status = (select s.status from public.sellers s where s.id = sellers.id)
      and commission_pct is not distinct from (select s.commission_pct from public.sellers s where s.id = sellers.id)
    )
  );

drop policy if exists products_read_active on public.products;
drop policy if exists products_seller_write on public.products;
drop policy if exists products_seller_update on public.products;
create policy products_read_active on public.products
  for select using (status = 'active' or public.owns_seller(seller_id) or public.is_admin());
create policy products_seller_write on public.products
  for insert with check (
    public.is_admin()
    or (
      public.seller_is_approved(seller_id)
      and status in ('draft', 'pending_review')
    )
  );
create policy products_seller_update on public.products
  for update
  using (public.owns_seller(seller_id) or public.is_admin())
  with check (
    public.is_admin()
    or (
      public.seller_is_approved(seller_id)
      and status in ('draft', 'pending_review', 'rejected')
      and status is distinct from 'active'
    )
  );

create policy product_images_read on public.product_images
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (p.status = 'active' or public.owns_seller(p.seller_id))
    )
  );
create policy product_images_write on public.product_images
  for all using (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and public.owns_seller(p.seller_id))
  )
  with check (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and public.owns_seller(p.seller_id))
  );

create policy product_variants_read on public.product_variants
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (p.status = 'active' or public.owns_seller(p.seller_id))
    )
  );
create policy product_variants_write on public.product_variants
  for all using (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and public.owns_seller(p.seller_id))
  )
  with check (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and public.owns_seller(p.seller_id))
  );

create policy inventory_read on public.inventory
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id
        and (p.status = 'active' or public.owns_seller(p.seller_id))
    )
  );
create policy inventory_write on public.inventory
  for all using (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.owns_seller(p.seller_id)
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.owns_seller(p.seller_id)
    )
  );

drop policy if exists carts_own on public.carts;
create policy carts_own on public.carts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cart_items_own on public.cart_items
  for all using (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
  )
  with check (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
  );

drop policy if exists orders_own on public.orders;
drop policy if exists orders_insert_own on public.orders;
create policy orders_own on public.orders
  for select using (user_id = auth.uid() or public.is_admin());
create policy orders_insert_own on public.orders
  for insert with check (user_id = auth.uid());

drop policy if exists seller_orders_party on public.seller_orders;
create policy seller_orders_party on public.seller_orders
  for select using (
    public.owns_seller(seller_id) or public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

create policy order_items_party on public.order_items
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = auth.uid()
    )
    or exists (
      select 1 from public.seller_orders so
      where so.id = seller_order_id and public.owns_seller(so.seller_id)
    )
  );

create policy payments_own on public.payments
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

create policy notifications_own on public.notifications
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists wardrobe_own on public.wardrobe_items;
drop policy if exists wishlist_own on public.wishlists;
create policy wardrobe_own on public.wardrobe_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy wishlist_own on public.wishlists
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy categories_read on public.categories for select using (true);
create policy brands_read on public.brands for select using (true);
create policy categories_admin on public.categories for all using (public.is_admin()) with check (public.is_admin());
create policy brands_admin on public.brands for all using (public.is_admin()) with check (public.is_admin());

create policy shipments_admin on public.shipments for all using (public.is_admin()) with check (public.is_admin());
create policy refunds_admin on public.refunds for all using (public.is_admin()) with check (public.is_admin());
create policy settlements_admin on public.settlements for all using (public.is_admin()) with check (public.is_admin());
create policy commissions_admin on public.commissions for all using (public.is_admin()) with check (public.is_admin());
create policy audit_logs_admin on public.audit_logs for select using (public.is_admin());
