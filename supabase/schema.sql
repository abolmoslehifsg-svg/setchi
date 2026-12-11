-- SETCHI 2.0 Marketplace schema — apply in Supabase SQL Editor, then rls.sql
-- Full file also in release zip / MARKETPLACE.md

create extension if not exists "pgcrypto";

create type public.user_role as enum ('customer', 'seller', 'admin', 'super_admin');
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
  owner_id uuid not null references public.profiles(id),
  shop_name text not null, slug text unique not null, description text,
  logo_url text, banner_url text, phone text, city text,
  status public.seller_status not null default 'pending',
  commission_pct numeric(5,2) not null default 15 check (commission_pct >= 0 and commission_pct <= 100),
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
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null, sort_order int default 0
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null, size text not null, color text not null,
  price integer not null check (price >= 0), compare_at_price integer,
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
  subtotal integer not null default 0, shipping_total integer not null default 0,
  discount_total integer not null default 0, grand_total integer not null default 0,
  currency text not null default 'IRT', note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.seller_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_id uuid not null references public.sellers(id),
  status public.seller_order_status not null default 'pending',
  items_subtotal integer not null default 0, shipping_fee integer not null default 0,
  commission_pct numeric(5,2) not null, commission_amount integer not null default 0,
  seller_net integer not null default 0, created_at timestamptz not null default now(),
  unique (order_id, seller_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_order_id uuid not null references public.seller_orders(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id),
  product_title_fa text not null, size text not null, color text not null,
  unit_price integer not null, quantity int not null check (quantity > 0), line_total integer not null
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status public.payment_status not null default 'pending',
  amount integer not null, gateway text, gateway_ref text, raw_callback jsonb,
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
  status text not null default 'requested', amount integer not null, reason text,
  evidence_urls text[] default '{}', created_at timestamptz not null default now()
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id),
  amount integer not null, status text not null default 'requested',
  period_start date, period_end date, paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  seller_order_id uuid not null references public.seller_orders(id) on delete cascade,
  amount integer not null, pct numeric(5,2) not null, created_at timestamptz not null default now()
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
create index if not exists idx_orders_user on public.orders(user_id);
create index if not exists idx_seller_orders_seller on public.seller_orders(seller_id);
create index if not exists idx_wardrobe_user on public.wardrobe_items(user_id);
