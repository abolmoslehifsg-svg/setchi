-- Manual rollback of 20261227_seller_system.sql (NOT run automatically; keep outside supabase/migrations/).
-- WARNING: removes the seller-side protections (guard triggers) and the seller RPCs. Products keep their data;
-- the review_note column is dropped (rejection reasons are lost).
do $do$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists product_images_seller_select on storage.objects;
    drop policy if exists product_images_seller_insert on storage.objects;
    drop policy if exists product_images_seller_update on storage.objects;
    drop policy if exists product_images_seller_delete on storage.objects;
  end if;
end $do$;
drop trigger if exists products_guard_seller_changes on public.products;
drop trigger if exists variants_guard_seller_changes on public.product_variants;
drop trigger if exists images_guard_seller_changes on public.product_images;
drop function if exists public.products_guard_seller_changes();
drop function if exists public.variants_guard_seller_changes();
drop function if exists public.images_guard_seller_changes();
drop function if exists public.seller_save_product(jsonb);
drop function if exists public.seller_set_product_inactive(uuid);
drop function if exists public.seller_list_products(text, text, text, int, int);
drop function if exists public.seller_get_product(uuid);
drop function if exists public.seller_list_orders(text, int, int);
drop function if exists public.seller_dashboard_stats(int);
drop function if exists public.admin_review_product(uuid, boolean, text);
drop function if exists public._seller_ctx();
drop function if exists public.my_approved_seller_id();
-- restore the original update policy of rls.sql
drop policy if exists products_seller_update on public.products;
create policy products_seller_update on public.products
  for update using (public.owns_seller(seller_id) or public.is_admin())
  with check (public.is_admin() or (public.is_not_banned() and public.seller_is_approved(seller_id) and status in ('draft', 'pending_review', 'rejected')));
alter table public.products drop column if exists review_note;
delete from public.app_migrations where name = '20261227_seller_system';
