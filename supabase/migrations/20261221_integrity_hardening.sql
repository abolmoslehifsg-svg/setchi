-- Phase 11: integrity + visibility hardening (additive, re-runnable).
--  * products / images / variants are public only while the SELLER is approved (suspended or rejected sellers vanish from direct API calls)
--  * stock rows: no DELETE through the API, variant_id immutable, quantity can not drop below reserved
--  * zero-priced variants are not sellable (price >= 1) — see create_order / storefront_stock / search
--  * every SECURITY DEFINER function pins search_path = public, pg_temp
-- Requires: schema.sql, rls.sql helpers (seller_is_approved, owns_seller, is_admin), commerce.sql (orders, order_items).

create or replace function public.seller_is_listed(sid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.sellers where id = sid and status = 'approved');
$$;

drop policy if exists products_read_active on public.products;
create policy products_read_active on public.products
  for select using (
    (status = 'active' and public.seller_is_listed(seller_id))
    or public.owns_seller(seller_id) or public.is_admin()
  );
drop policy if exists product_images_read on public.product_images;
create policy product_images_read on public.product_images
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id
        and (public.owns_seller(p.seller_id) or (p.status = 'active' and public.seller_is_listed(p.seller_id)))
    )
  );
drop policy if exists product_variants_read on public.product_variants;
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
drop policy if exists inventory_write on public.inventory;
drop policy if exists inventory_insert on public.inventory;
drop policy if exists inventory_update on public.inventory;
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

-- purchasable stock view (unchanged; it must not reference price: migration 14 re-alters that column type)
create or replace view public.storefront_stock with (security_invoker = false) as
select i.variant_id,
       v.product_id,
       greatest(0, i.quantity - i.reserved) as available
from public.inventory i
join public.product_variants v on v.id = i.variant_id
join public.products p on p.id = v.product_id
join public.sellers s on s.id = p.seller_id
where v.is_active and p.status = 'active' and s.status = 'approved';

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

-- ---------- inventory protection ----------
-- Sellers may edit the stock (quantity) of their own variants. They can never: touch the reservation counter, delete a stock
-- row, re-point a stock row to another variant, or lower quantity below what is reserved (that would oversell paid/pending
-- orders). Nobody (not even a service role) may delete a row that still has reservations.
create or replace function public.inventory_guard_reserved()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated'); -- inside our security-definer functions current_user is the owner
begin
  if tg_op = 'DELETE' then
    if old.reserved > 0 then
      raise exception 'stock with active reservations can not be deleted' using errcode = '23503';
    end if;
    -- pg_trigger_depth() = 1: a direct DELETE. A cascade from deleting an (unused) variant runs one level deeper and is allowed.
    if api and pg_trigger_depth() = 1 then
      raise exception 'stock rows can not be deleted through the API; deactivate the variant instead' using errcode = '42501';
    end if;
    return old;
  end if;
  if api then
    if tg_op = 'INSERT' and new.reserved <> 0 then
      raise exception 'reserved is managed by the order functions' using errcode = '42501';
    elsif tg_op = 'UPDATE' then
      if new.variant_id is distinct from old.variant_id then
        raise exception 'variant_id of a stock row is immutable' using errcode = '42501';
      end if;
      if new.reserved is distinct from old.reserved then
        raise exception 'reserved is managed by the order functions' using errcode = '42501';
      end if;
    end if;
    if new.quantity < new.reserved then
      raise exception 'quantity can not be lower than the reserved amount' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists inventory_guard_reserved on public.inventory;
create trigger inventory_guard_reserved before insert or update or delete on public.inventory
  for each row execute function public.inventory_guard_reserved();

-- Free (zero-priced) products are not supported: money flows (payment attempts, ledger) require positive amounts.
-- NOT VALID = enforced for every new/changed row without failing on legacy rows.
alter table public.product_variants drop constraint if exists product_variants_price_check;
alter table public.product_variants drop constraint if exists product_variants_price_positive;
alter table public.product_variants add constraint product_variants_price_positive
  check (price between 1 and 9007199254740991) not valid;
alter table public.order_items drop constraint if exists order_items_unit_price_positive;
alter table public.order_items add constraint order_items_unit_price_positive check (unit_price > 0) not valid;


-- internal bookkeeping table: no API access at all
create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
alter table public.app_migrations enable row level security;
revoke all on public.app_migrations from anon, authenticated;

-- ---------- SECURITY DEFINER hardening ----------
-- `search_path = public` alone still lets pg_temp shadow relations; every definer function must pin `public, pg_temp`.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;


-- Definer functions that API callers must not (or need not) execute directly. Trigger functions are never called by clients.
revoke all on function public.claim_seller_role() from public, anon;
grant execute on function public.claim_seller_role() to authenticated;
revoke all on function public.register_seller(text, text, text, text, text) from public, anon;
grant execute on function public.register_seller(text, text, text, text, text) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sellers_guard_protected_columns() from public, anon, authenticated;

insert into public.app_migrations (name) values ('20261221_integrity_hardening') on conflict do nothing;
