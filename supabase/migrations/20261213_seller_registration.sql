-- Seller registration RPCs for databases created before they existed. Safe to re-run.
-- Requires: schema.sql tables (profiles, sellers) and the sellers_owner_id_key unique index
-- from 20261212_contract_fixes.sql (one shop per user).
-- Same text as the tail of supabase/schema.sql.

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

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261213_seller_registration') on conflict do nothing;
