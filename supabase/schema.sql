-- SETCHI 2.0 Marketplace schema — apply in Supabase SQL Editor, then rls.sql
-- Order of execution: schema.sql, then rls.sql. Later changes: supabase/migrations/*.sql (in date order).

create extension if not exists "pgcrypto";

create type public.user_role as enum ('customer', 'seller', 'admin', 'super_admin', 'support_agent', 'logistics_manager');
create type public.seller_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.product_status as enum ('draft', 'pending_review', 'active', 'inactive', 'rejected');
create type public.order_status as enum ('pending_payment', 'paid', 'processing', 'partially_shipped', 'shipped', 'delivered', 'cancelled', 'refunded', 'partially_refunded');
create type public.seller_order_status as enum ('pending', 'accepted', 'preparing', 'shipped', 'delivered', 'cancelled', 'refunded');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded', 'partially_refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'customer',
  display_name text, phone text, avatar_url text,
  is_banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text, full_name text not null, phone text not null,
  province text, city text not null, address_line text not null, postal_code text,
  is_default boolean not null default false, created_at timestamptz not null default now()
);

create table public.sellers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id), -- one shop per user
  shop_name text not null, slug text unique not null, description text,
  logo_url text, banner_url text, phone text, city text,
  status public.seller_status not null default 'pending',
  commission_pct numeric(5,2) not null default 12 check (commission_pct >= 0 and commission_pct <= 100),
  payout_info jsonb default '{}'::jsonb, legal_info jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null, name_fa text not null, name_en text,
  parent_id uuid references public.categories(id), sort_order int default 0
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null, name text not null, name_fa text
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id) on delete cascade,
  category_id uuid references public.categories(id),
  brand_id uuid references public.brands(id),
  title text not null, title_fa text not null,
  description text, description_fa text,
  status public.product_status not null default 'draft',
  fabric text, tags text[] default '{}',
  external_ref text,                 -- 'sample:<id>' for imported sample catalog rows (see migrations/20261217_catalog_import.sql)
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null, sort_order int default 0,
  storage_path text                  -- Storage object path (bucket product-images) for admin-uploaded images; see migrations/20261223_admin_products.sql
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null, size text not null, color text not null,
  price bigint not null check (price between 1 and 9007199254740991), compare_at_price bigint, -- IRR
  weight_grams int, is_active boolean not null default true,
  unique (product_id, size, color), unique (sku)
);

create table public.inventory (
  variant_id uuid primary key references public.product_variants(id) on delete cascade,
  quantity int not null default 0 check (quantity >= 0),
  reserved int not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  check (reserved <= quantity)
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id),
  quantity int not null default 1 check (quantity > 0),
  unique (cart_id, variant_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  status public.order_status not null default 'pending_payment',
  address_snapshot jsonb not null,
  -- all amounts: IRR (rial), bigint. 1 toman = 10 IRR (see src/lib/money.ts)
  subtotal bigint not null default 0 check (subtotal between 0 and 9007199254740991),
  shipping_total bigint not null default 0 check (shipping_total between 0 and 9007199254740991),
  discount_total bigint not null default 0 check (discount_total between 0 and 9007199254740991),
  grand_total bigint not null default 0 check (grand_total between 0 and 9007199254740991),
  currency text not null default 'IRR' check (currency = 'IRR'), note text,
  order_code text unique,            -- customer-facing code; primary key stays the uuid
  idempotency_key text,              -- client retry key (see create_order)
  request_hash text,                 -- sha256 of the effective request; detects key reuse with another payload
  expires_at timestamptz,            -- unpaid orders release their stock reservation after this
  stock_state text not null default 'none' check (stock_state in ('none', 'reserved', 'committed', 'released')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.seller_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_id uuid not null references public.sellers(id),
  status public.seller_order_status not null default 'pending',
  items_subtotal bigint not null default 0, shipping_fee bigint not null default 0,
  commission_pct numeric(5,2) not null, commission_amount bigint not null default 0,
  seller_net bigint not null default 0, created_at timestamptz not null default now(),
  unique (order_id, seller_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_order_id uuid not null references public.seller_orders(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id),
  product_title_fa text not null, size text not null, color text not null,
  unit_price bigint not null, quantity int not null check (quantity > 0), line_total bigint not null
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status public.payment_status not null default 'pending',
  amount bigint not null, gateway text, gateway_ref text, raw_callback jsonb,
  paid_at timestamptz, created_at timestamptz not null default now()
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  seller_order_id uuid not null references public.seller_orders(id) on delete cascade,
  status text not null default 'pending', carrier text, tracking_code text,
  shipped_at timestamptz, delivered_at timestamptz, created_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  seller_order_id uuid references public.seller_orders(id),
  order_item_id uuid references public.order_items(id),
  status text not null default 'requested', amount bigint not null, reason text,
  evidence_urls text[] default '{}', created_at timestamptz not null default now()
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id),
  amount bigint not null, status text not null default 'requested',
  period_start date, period_end date, paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  seller_order_id uuid not null references public.seller_orders(id) on delete cascade,
  amount bigint not null, pct numeric(5,2) not null, created_at timestamptz not null default now()
);

create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_url text, name text, category text not null,
  main_color text, style text, season text, fit text,
  meta jsonb default '{}'::jsonb, created_at timestamptz not null default now()
);

create table public.wishlists (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, body text, read_at timestamptz, created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null, entity text, entity_id text,
  meta jsonb default '{}'::jsonb, created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email), 'customer');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create index if not exists idx_products_seller on public.products(seller_id);
create unique index if not exists products_seller_external_ref_key on public.products(seller_id, external_ref) where external_ref is not null;
create index if not exists idx_orders_user on public.orders(user_id);
create unique index if not exists orders_user_idempotency_key on public.orders(user_id, idempotency_key) where idempotency_key is not null;
create unique index if not exists payments_gateway_ref_key on public.payments(gateway, gateway_ref) where gateway_ref is not null;
create unique index if not exists shipments_seller_order_key on public.shipments(seller_order_id);

-- Applied-migration history (each file under supabase/migrations records itself here)
create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
create index if not exists idx_seller_orders_seller on public.seller_orders(seller_id);
create index if not exists idx_wardrobe_user on public.wardrobe_items(user_id);


-- Client-safe: only elevates own profile customer -> seller (not admin)
create or replace function public.claim_seller_role()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  -- Must have a seller application (pending or approved) owned by this user
  if not exists (
    select 1 from public.sellers s
    where s.owner_id = auth.uid()
      and s.status in ('pending', 'approved')
  ) then
    raise exception 'no seller application for this user';
  end if;
  update public.profiles
  set role = 'seller', updated_at = now()
  where id = auth.uid()
    and role in ('customer', 'seller')
    and coalesce(is_banned, false) = false;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'profile role not updated (banned or invalid role)';
  end if;
end;
$$;

revoke all on function public.claim_seller_role() from public, anon;
grant execute on function public.claim_seller_role() to authenticated;


-- Atomic seller registration: shop row + profile role change in ONE transaction.
-- Any failure (taken slug, second shop, banned user, admin role, ...) rolls back both.
create or replace function public.register_seller(
  p_shop_name text, p_slug text, p_phone text default null,
  p_city text default null, p_description text default null
)
returns table (
  id uuid, owner_id uuid, shop_name text, slug text, description text,
  logo_url text, banner_url text, city text, status public.seller_status, commission_pct numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = uid and not coalesce(p.is_banned, false)) then
    raise exception 'profile missing or banned' using errcode = '42501';
  end if;

  insert into public.sellers (owner_id, shop_name, slug, phone, city, description, status, commission_pct)
  values (uid, p_shop_name, p_slug, nullif(p_phone, ''), nullif(p_city, ''), nullif(p_description, ''), 'pending', 12)
  returning sellers.id into new_id;

  update public.profiles
  set role = 'seller', updated_at = now()
  where profiles.id = uid and profiles.role in ('customer', 'seller');
  if not found then
    raise exception 'profile role cannot become seller' using errcode = '42501';
  end if;

  return query
    select s.id, s.owner_id, s.shop_name, s.slug, s.description, s.logo_url, s.banner_url,
           s.city, s.status, s.commission_pct
    from public.sellers s where s.id = new_id;
end;
$$;

revoke all on function public.register_seller(text, text, text, text, text) from public, anon;
grant execute on function public.register_seller(text, text, text, text, text) to authenticated;
