-- SETCHI catalog diagnostic — STRICTLY READ-ONLY (one SELECT, counts only, no customer data, no secrets).
-- Run in the Supabase SQL editor (as the default postgres role, which bypasses RLS and therefore sees the real data).
-- Purpose: explain WHY the storefront query
--   products?status=eq.active & sellers.status=eq.approved & product_variants.is_active=eq.true
-- returns nothing. Each row is one independent condition; read them top to bottom.
-- A storefront-visible product needs ALL of: product.status='active', seller.status='approved' (and the seller row must exist),
-- >=1 variant with is_active and price>0, and (to be buyable) an inventory row with quantity-reserved >= 1.
with
s as (select status::text as st, count(*) n from public.sellers group by 1),
p as (select status::text as st, count(*) n from public.products group by 1),
ok_seller as (select id from public.sellers where status = 'approved'),
av as (select distinct product_id from public.product_variants where is_active and price > 0),
img as (select distinct product_id from public.product_images where coalesce(url, '') <> ''),
stock as (
  select distinct v.product_id
  from public.product_variants v join public.inventory i on i.variant_id = v.id
  where v.is_active and v.price > 0 and i.quantity - i.reserved >= 1
),
elig as (
  select pr.id from public.products pr
  where pr.status = 'active' and pr.seller_id in (select id from ok_seller) and pr.id in (select product_id from av)
)
select ord, check_name, value, hint from (
  select 10 ord, 'sellers: total' check_name, (select count(*) from public.sellers)::text value, 'no sellers => nothing can be listed' hint
  union all select 11, 'sellers: approved', (select count(*) from ok_seller)::text, '0 => storefront is empty by design (sellers.status=approved filter / RLS seller_is_listed)'
  union all select 12, 'sellers by status', coalesce((select string_agg(st || '=' || n, ', ' order by st) from s), '(none)'), 'pending/rejected/suspended sellers are invisible to the public'
  union all select 20, 'products: total', (select count(*) from public.products)::text, '0 => no data was ever imported/created'
  union all select 21, 'products by status', coalesce((select string_agg(st || '=' || n, ', ' order by st) from p), '(none)'), 'only status=active is public; draft/pending_review/inactive/rejected are not'
  union all select 22, 'products: sample/demo (external_ref like sample:%)', (select count(*) from public.products where external_ref like 'sample:%')::text, 'demo content is identifiable by external_ref'
  union all select 23, 'products: active but seller NOT approved / missing', (select count(*) from public.products pr where pr.status = 'active' and pr.seller_id not in (select id from ok_seller))::text, '>0 => products exist but their seller is not approved'
  union all select 30, 'variants: total', (select count(*) from public.product_variants)::text, ''
  union all select 31, 'variants: active (is_active and price>0)', (select count(*) from public.product_variants where is_active and price > 0)::text, '0 => product_variants.is_active=eq.true filter removes everything'
  union all select 32, 'products: active with NO active priced variant', (select count(*) from public.products pr where pr.status = 'active' and pr.id not in (select product_id from av))::text, '>0 => active products hidden by the variant filter'
  union all select 40, 'products linked to an approved seller', (select count(*) from public.products where seller_id in (select id from ok_seller))::text, ''
  union all select 41, 'products ELIGIBLE for public display (active + approved seller + active variant)', (select count(*) from elig)::text, '0 => this is the root cause of an empty catalog; the earlier rows say which condition fails'
  union all select 42, 'eligible products with >=1 image', (select count(*) from elig where id in (select product_id from img))::text, 'products without images render the branded fallback'
  union all select 43, 'eligible products with sellable stock (quantity-reserved>=1)', (select count(*) from elig where id in (select product_id from stock))::text, 'no stock => visible but "ناموجود"'
  union all select 50, 'inventory rows: total', (select count(*) from public.inventory)::text, ''
  union all select 51, 'variants without an inventory row', (select count(*) from public.product_variants v where not exists (select 1 from public.inventory i where i.variant_id = v.id))::text, '>0 => cannot be bought'
  union all select 60, 'view storefront_stock exists', (to_regclass('public.storefront_stock') is not null)::text, 'false => migration 20261219/20261225 not applied'
  union all select 61, 'view storefront_stock security_invoker', coalesce((select (coalesce(c.reloptions, '{}') @> array['security_invoker=true'])::text from pg_class c where c.oid = to_regclass('public.storefront_stock')), 'n/a'), 'must be true (20261225)'
  union all select 62, 'applied migrations (app_migrations rows)', coalesce((select count(*)::text from public.app_migrations), 'table missing'), 'compare with PRODUCTION_DRIFT_AUDIT.sql'
) t order by ord;
