-- Phase 10: storefront product search.
-- Visibility is enforced HERE (active product + approved seller + active variant), the function returns ONLY product ids
-- and a total, never inventory, seller or cost data; the client then loads the normal catalog rows for those ids.
-- Additive and re-runnable. Requires nothing but schema.sql.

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
        where v.product_id = pr.id and v.is_active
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
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke all on function public.search_storefront_products(text, text, text, text, bigint, bigint, int, int) from public;
grant execute on function public.search_storefront_products(text, text, text, text, bigint, bigint, int, int) to anon, authenticated;
revoke all on function public.fa_norm(text) from public;
grant execute on function public.fa_norm(text) to anon, authenticated;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261220_search_products') on conflict do nothing;
