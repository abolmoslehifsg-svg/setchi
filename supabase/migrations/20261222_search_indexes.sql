-- Phase 11: indexes for the storefront search / catalog access patterns. Additive and re-runnable (create index if not exists).
-- Query patterns (see search_storefront_products): products filtered by status='active' (+ category) ordered by created_at;
-- variants looked up by product_id with is_active and a price range; categories by slug; sellers by status.

create index if not exists idx_products_active_category_created
  on public.products (category_id, created_at desc) where status = 'active';
create index if not exists idx_products_active_created
  on public.products (created_at desc, id) where status = 'active';
create index if not exists idx_variants_product_active_price
  on public.product_variants (product_id, price) where is_active;
create index if not exists idx_sellers_approved
  on public.sellers (id) where status = 'approved';

-- OPTIONAL substring-search acceleration (the search uses LIKE '%text%' on fa_norm(...)): a trigram index needs the
-- pg_trgm extension. It is created only if the extension can be enabled; otherwise the migration still succeeds and
-- search simply stays a sequential scan over the (active) catalog. NOT verified on a real Supabase project.
do $$
begin
  create extension if not exists pg_trgm;
  execute 'create index if not exists idx_products_title_fa_trgm on public.products using gin (public.fa_norm(title_fa) gin_trgm_ops)';
exception when others then
  raise notice 'pg_trgm index skipped: %', sqlerrm;
end $$;

insert into public.app_migrations (name) values ('20261222_search_indexes') on conflict do nothing;
