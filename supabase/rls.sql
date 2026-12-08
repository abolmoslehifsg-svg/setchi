-- Row Level Security for SETCHI marketplace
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

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','super_admin') from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.owns_seller(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.sellers where id = sid and owner_id = auth.uid());
$$;

create policy profiles_select_own on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update using (id = auth.uid() or public.is_admin());
create policy addresses_all_own on public.addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy sellers_read_approved on public.sellers for select using (status = 'approved' or owner_id = auth.uid() or public.is_admin());
create policy sellers_insert_own on public.sellers for insert with check (owner_id = auth.uid());
create policy sellers_update_own on public.sellers for update using (owner_id = auth.uid() or public.is_admin());
create policy products_read_active on public.products for select using (status = 'active' or public.owns_seller(seller_id) or public.is_admin());
create policy products_seller_write on public.products for insert with check (public.owns_seller(seller_id) or public.is_admin());
create policy products_seller_update on public.products for update using (public.owns_seller(seller_id) or public.is_admin());
create policy carts_own on public.carts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy orders_own on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy orders_insert_own on public.orders for insert with check (user_id = auth.uid());
create policy seller_orders_party on public.seller_orders for select using (
  public.owns_seller(seller_id) or public.is_admin() or
  exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
);
create policy wardrobe_own on public.wardrobe_items for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy wishlist_own on public.wishlists for all using (user_id = auth.uid()) with check (user_id = auth.uid());
