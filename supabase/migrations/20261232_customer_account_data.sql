-- 20261232 — customer account data (favorites, saved looks) owned by the signed-in user.
-- Additive and re-runnable. Product favorites reuse the existing public.wishlists (RLS wishlist_own); this adds the two
-- tables that had no database home: favourite outfits and saved looks. Requires 20261231 (is_not_banned etc. come from the base schema).
create table if not exists public.user_outfit_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  outfit_id text not null check (outfit_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, outfit_id)
);
create table if not exists public.user_saved_looks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  outfit_id text not null check (outfit_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  product_ids text[] not null default '{}' check (cardinality(product_ids) <= 20),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  created_at timestamptz not null default now(),
  unique (user_id, outfit_id, product_ids)
);
create index if not exists user_saved_looks_user_idx on public.user_saved_looks (user_id, created_at desc);

alter table public.user_outfit_favorites enable row level security;
alter table public.user_saved_looks enable row level security;
drop policy if exists outfit_fav_own on public.user_outfit_favorites;
drop policy if exists saved_looks_own on public.user_saved_looks;
create policy outfit_fav_own on public.user_outfit_favorites for all
  using (user_id = auth.uid() and public.is_not_banned()) with check (user_id = auth.uid() and public.is_not_banned());
create policy saved_looks_own on public.user_saved_looks for all
  using (user_id = auth.uid() and public.is_not_banned()) with check (user_id = auth.uid() and public.is_not_banned());
revoke all on public.user_outfit_favorites, public.user_saved_looks from anon, authenticated;
grant select, insert, delete on public.user_outfit_favorites to authenticated;
grant select, insert, update, delete on public.user_saved_looks to authenticated;

-- Atomically replaces the caller's persisted cart (SECURITY INVOKER: carts/cart_items RLS decides, nothing is bypassed).
-- Prices are never stored: the cart keeps (variant, quantity); create_order prices every line on the server.
create or replace function public.replace_my_cart(p_items jsonb) returns integer
language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_cart uuid; v_n integer := 0; r record;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid cart' using errcode = '22023';
  end if;
  insert into public.carts (user_id) values (auth.uid()) on conflict (user_id) do update set updated_at = now() returning id into v_cart;
  delete from public.cart_items where cart_id = v_cart;
  for r in select (e->>'variant_id')::uuid as variant_id, least(greatest((e->>'quantity')::int, 1), 10) as quantity
           from jsonb_array_elements(p_items) e
  loop
    insert into public.cart_items (cart_id, variant_id, quantity) values (v_cart, r.variant_id, r.quantity)
    on conflict (cart_id, variant_id) do update set quantity = least(public.cart_items.quantity + excluded.quantity, 10);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.replace_my_cart(jsonb) from public, anon;
grant execute on function public.replace_my_cart(jsonb) to authenticated;

insert into public.app_migrations (name) values ('20261232_customer_account_data') on conflict do nothing;
