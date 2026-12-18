-- SETCHI RLS — idempotent (named DROP only for policies this file owns)
-- Apply after schema.sql. Safe to re-run without wiping unrelated policies.

-- Roles used by the app (src/lib/marketplace/config.ts). No-op when schema.sql already has them.
alter type public.user_role add value if not exists 'support_agent';
alter type public.user_role add value if not exists 'logistics_manager';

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

create or replace function public.is_not_banned()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select not coalesce(is_banned, false) from public.profiles where id = auth.uid()),
    false
  );
$$;

create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.my_is_banned()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_banned from public.profiles where id = auth.uid()), true);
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

-- Public visibility: the seller is approved (any caller). seller_is_approved() above additionally requires ownership (write side).
create or replace function public.seller_is_listed(sid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.sellers where id = sid and status = 'approved');
$$;

-- Named drops only (does not remove foreign/custom policies)
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists addresses_all_own on public.addresses;
drop policy if exists sellers_read_approved on public.sellers;
drop policy if exists sellers_insert_own on public.sellers;
drop policy if exists sellers_update_own on public.sellers;
drop policy if exists products_read_active on public.products;
drop policy if exists products_seller_write on public.products;
drop policy if exists products_seller_update on public.products;
drop policy if exists product_images_read on public.product_images;
drop policy if exists product_images_write on public.product_images;
drop policy if exists product_variants_read on public.product_variants;
drop policy if exists product_variants_write on public.product_variants;
drop policy if exists inventory_read on public.inventory;
drop policy if exists inventory_write on public.inventory;
drop policy if exists inventory_insert on public.inventory;
drop policy if exists inventory_update on public.inventory;
drop policy if exists carts_own on public.carts;
drop policy if exists cart_items_own on public.cart_items;
drop policy if exists orders_own on public.orders;
drop policy if exists orders_insert_own on public.orders;
drop policy if exists seller_orders_party on public.seller_orders;
drop policy if exists order_items_party on public.order_items;
drop policy if exists payments_own on public.payments;
drop policy if exists notifications_own on public.notifications;
drop policy if exists wardrobe_own on public.wardrobe_items;
drop policy if exists wishlist_own on public.wishlists;
drop policy if exists categories_read on public.categories;
drop policy if exists brands_read on public.brands;
drop policy if exists categories_admin on public.categories;
drop policy if exists brands_admin on public.brands;
drop policy if exists shipments_admin on public.shipments;
drop policy if exists refunds_admin on public.refunds;
drop policy if exists settlements_admin on public.settlements;
drop policy if exists commissions_admin on public.commissions;
drop policy if exists audit_logs_admin on public.audit_logs;

-- Profiles
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles
  for update
  using ((id = auth.uid() and public.is_not_banned()) or public.is_admin())
  with check (
    public.is_admin()
    or (
      id = auth.uid()
      and public.is_not_banned()
      and role = public.my_role()
      and is_banned is not distinct from public.my_is_banned()
    )
  );

create policy addresses_all_own on public.addresses
  for all
  using (user_id = auth.uid() and public.is_not_banned())
  with check (user_id = auth.uid() and public.is_not_banned());

-- Sellers
create policy sellers_read_approved on public.sellers
  for select using (status = 'approved' or owner_id = auth.uid() or public.is_admin());
-- No direct INSERT policy on sellers: registration goes through public.register_seller() (atomic shop + role).
-- No self-referencing subquery here (it can recurse back into this table's policies).
-- Row access is checked by the policy; WHICH columns an owner may change is enforced by
-- the BEFORE UPDATE trigger below.
create policy sellers_update_own on public.sellers
  for update
  using ((owner_id = auth.uid() and public.is_not_banned()) or public.is_admin())
  with check ((owner_id = auth.uid() and public.is_not_banned()) or public.is_admin());

create or replace function public.sellers_guard_protected_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null for service_role / SQL editor / migrations: those stay unrestricted.
  if auth.uid() is not null and not public.is_admin() then
    if new.status is distinct from old.status
       or new.commission_pct is distinct from old.commission_pct
       or new.owner_id is distinct from old.owner_id then
      raise exception 'status, commission_pct and owner_id can only be changed by an admin'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sellers_guard_protected_columns on public.sellers;
create trigger sellers_guard_protected_columns
  before update on public.sellers
  for each row execute function public.sellers_guard_protected_columns();

-- Products
create policy products_read_active on public.products
  for select using (
    (status = 'active' and public.seller_is_listed(seller_id))
    or public.owns_seller(seller_id) or public.is_admin()
  );
create policy products_seller_write on public.products
  for insert with check (
    public.is_admin()
    or (
      public.is_not_banned()
      and public.seller_is_approved(seller_id)
      and status in ('draft', 'pending_review')
    )
  );
create policy products_seller_update on public.products
  for update
  using (public.owns_seller(seller_id) or public.is_admin())
  with check (
    public.is_admin()
    or (
      public.is_not_banned()
      and public.seller_is_approved(seller_id)
      and status in ('draft', 'pending_review', 'rejected')
    )
  );

create policy product_images_read on public.product_images
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (public.owns_seller(p.seller_id) or (p.status = 'active' and public.seller_is_listed(p.seller_id)))
    )
  );
create policy product_images_write on public.product_images
  for all using (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.products p where p.id = product_id and public.seller_is_approved(p.seller_id)
    ))
  )
  with check (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.products p where p.id = product_id and public.seller_is_approved(p.seller_id)
    ))
  );

create policy product_variants_read on public.product_variants
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (
          public.owns_seller(p.seller_id)
          or (p.status = 'active' and product_variants.is_active and public.seller_is_listed(p.seller_id))
        )
    )
  );
create policy product_variants_write on public.product_variants
  for all using (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.products p where p.id = product_id and public.seller_is_approved(p.seller_id)
    ))
  )
  with check (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.products p where p.id = product_id and public.seller_is_approved(p.seller_id)
    ))
  );

create policy inventory_read on public.inventory
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.owns_seller(p.seller_id)
    )
  );
create policy inventory_insert on public.inventory
  for insert with check (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.seller_is_approved(p.seller_id) and public.owns_seller(p.seller_id)
    ))
  );
create policy inventory_update on public.inventory
  for update using (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.seller_is_approved(p.seller_id) and public.owns_seller(p.seller_id)
    ))
  )
  with check (
    public.is_admin()
    or (public.is_not_banned() and exists (
      select 1 from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = variant_id and public.seller_is_approved(p.seller_id) and public.owns_seller(p.seller_id)
    ))
  );
-- No DELETE policy on purpose: stock rows are never deleted through the API (deactivate the variant instead).;

create policy carts_own on public.carts
  for all
  using (user_id = auth.uid() and public.is_not_banned())
  with check (user_id = auth.uid() and public.is_not_banned());
create policy cart_items_own on public.cart_items
  for all using (
    public.is_not_banned()
    and exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
  )
  with check (
    public.is_not_banned()
    and exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
  );

-- Orders: read-only for clients; creation and status changes go through trusted functions
create policy orders_own on public.orders
  for select using ((user_id = auth.uid() and public.is_not_banned()) or public.is_admin());
-- No INSERT policy on orders/seller_orders/order_items: they are created only by public.create_order()
-- (server-side prices, totals, stock reservation). See supabase/commerce.sql.

create policy seller_orders_party on public.seller_orders
  for select using (
    public.owns_seller(seller_id) or public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

create policy order_items_party on public.order_items
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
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
  for all
  using (user_id = auth.uid() and public.is_not_banned())
  with check (user_id = auth.uid() and public.is_not_banned());

create policy wardrobe_own on public.wardrobe_items
  for all
  using (user_id = auth.uid() and public.is_not_banned())
  with check (user_id = auth.uid() and public.is_not_banned());
create policy wishlist_own on public.wishlists
  for all
  using (user_id = auth.uid() and public.is_not_banned())
  with check (user_id = auth.uid() and public.is_not_banned());

create policy categories_read on public.categories for select using (true);
create policy brands_read on public.brands for select using (true);
create policy categories_admin on public.categories for all using (public.is_admin()) with check (public.is_admin());
create policy brands_admin on public.brands for all using (public.is_admin()) with check (public.is_admin());

create policy shipments_admin on public.shipments for all using (public.is_admin()) with check (public.is_admin());
create policy refunds_admin on public.refunds for all using (public.is_admin()) with check (public.is_admin());
create policy settlements_admin on public.settlements for all using (public.is_admin()) with check (public.is_admin());
create policy commissions_admin on public.commissions for all using (public.is_admin()) with check (public.is_admin());
create policy audit_logs_admin on public.audit_logs for select using (public.is_admin());


-- Seller private data --------------------------------------------------------
-- RLS is row-level: without this, anyone (even anon) could read phone / payout_info /
-- legal_info of every approved seller through `sellers_read_approved`.
-- Clients only get the public columns; private fields go through the RPC below.
revoke select on public.sellers from anon, authenticated;
grant select (
  id, owner_id, shop_name, slug, description, logo_url, banner_url, city,
  status, commission_pct, created_at, updated_at
) on public.sellers to anon, authenticated;

create or replace function public.get_seller_private(sid uuid)
returns table (phone text, payout_info jsonb, legal_info jsonb)
language sql stable security definer set search_path = public as $$
  select s.phone, s.payout_info, s.legal_info
  from public.sellers s
  where s.id = sid and (s.owner_id = auth.uid() or public.is_admin());
$$;
revoke all on function public.get_seller_private(uuid) from public, anon;
grant execute on function public.get_seller_private(uuid) to authenticated;

-- Customer-visible stock (Phase 9) ---------------------------------------------
-- Customers must not see inventory.quantity / inventory.reserved. They read the sellable amount only, from this
-- owner-privileged view, restricted to purchasable variants (active variant, active product, approved seller).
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
revoke all on public.inventory from anon;

-- ---------- Phase 10: storefront search (mirrors migrations/20261220_search_products.sql) ----------
create or replace function public.fa_norm(t text) returns text
language sql immutable parallel safe as $$
  select lower(translate(coalesce(t, ''), 'يكۀ‌۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩ـ', 'یکه 01234567890123456789'))
$$;

create or replace function public.search_storefront_products(
  p_query text default null,
  p_category text default null,
  p_color text default null,
  p_size text default null,
  p_min_price bigint default null,   -- IRR (the client converts toman once)
  p_max_price bigint default null,   -- IRR
  p_limit int default 12,
  p_offset int default 0
) returns table (product_id uuid, total_count bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  with q as (
    select nullif(btrim(left(p_query, 80)), '') as raw
  ), pat as (
    select case when raw is null then null
      else '%' || replace(replace(replace(public.fa_norm(raw), '\', '\\'), '%', '\%'), '_', '\_') || '%' end as p
    from q
  ), hits as (
    select pr.id, pr.created_at,
      case
        when pat.p is null then 3
        when public.fa_norm(pr.title_fa) like pat.p or public.fa_norm(pr.title) like pat.p then 0
        when public.fa_norm(b.name_fa) like pat.p or public.fa_norm(b.name) like pat.p then 1
        when public.fa_norm(c.name_fa) like pat.p or public.fa_norm(c.slug) like pat.p then 2
        else 3
      end as rank
    from public.products pr
    join public.sellers s on s.id = pr.seller_id and s.status = 'approved'
    left join public.brands b on b.id = pr.brand_id
    left join public.categories c on c.id = pr.category_id
    cross join pat
    where pr.status = 'active'
      and (p_category is null or c.slug = p_category)
      and exists (
        select 1 from public.product_variants v
        where v.product_id = pr.id and v.is_active and v.price > 0
          and (p_color is null or public.fa_norm(v.color) = public.fa_norm(p_color))
          and (p_size is null or upper(v.size) = upper(p_size))
          and (p_min_price is null or v.price >= p_min_price)
          and (p_max_price is null or v.price <= p_max_price)
      )
      and (
        pat.p is null
        or public.fa_norm(pr.title_fa) like pat.p or public.fa_norm(pr.title) like pat.p
        or public.fa_norm(pr.description_fa) like pat.p or public.fa_norm(pr.description) like pat.p
        or public.fa_norm(b.name_fa) like pat.p or public.fa_norm(b.name) like pat.p
        or public.fa_norm(c.name_fa) like pat.p or public.fa_norm(c.slug) like pat.p
        or exists (select 1 from unnest(coalesce(pr.tags, '{}')) t where public.fa_norm(t) like pat.p)
      )
  )
  select id, count(*) over ()
  from hits
  order by rank, created_at desc, id
  limit least(greatest(coalesce(p_limit, 12), 1), 48)
  offset least(greatest(coalesce(p_offset, 0), 0), 1000)  -- hard cap: deep offsets cannot be used to force huge scans
$$;

revoke all on function public.search_storefront_products(text, text, text, text, bigint, bigint, int, int) from public;
grant execute on function public.search_storefront_products(text, text, text, text, bigint, bigint, int, int) to anon, authenticated;
revoke all on function public.fa_norm(text) from public;
grant execute on function public.fa_norm(text) to anon, authenticated;

-- Definer functions that API callers must not (or need not) execute directly. Trigger functions are never called by clients.
revoke all on function public.claim_seller_role() from public, anon;
grant execute on function public.claim_seller_role() to authenticated;
revoke all on function public.register_seller(text, text, text, text, text) from public, anon;
grant execute on function public.register_seller(text, text, text, text, text) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sellers_guard_protected_columns() from public, anon, authenticated;
