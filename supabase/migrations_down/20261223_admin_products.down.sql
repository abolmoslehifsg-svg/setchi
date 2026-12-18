-- Manual rollback of 20261223_admin_products.sql (NOT run automatically; keep outside supabase/migrations/).
-- Products, variants and images created through the functions stay (they are ordinary rows).
drop function if exists public.admin_list_orphan_images();
drop function if exists public.admin_bulk_price(text, text, numeric);
drop function if exists public.admin_delete_product(uuid);
drop function if exists public.admin_set_product_status(uuid, text);
drop function if exists public.admin_save_product(jsonb);
drop function if exists public._admin_guard();
do $do$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists product_images_admin_select on storage.objects;
    drop policy if exists product_images_admin_insert on storage.objects;
    drop policy if exists product_images_admin_update on storage.objects;
    drop policy if exists product_images_admin_delete on storage.objects;
  end if;
end $do$;
-- The column product_images.storage_path and the bucket 'product-images' are kept on purpose (dropping them would lose the
-- references to uploaded files). Remove the bucket in the Supabase dashboard if you really want it gone.
delete from public.app_migrations where name = '20261223_admin_products';
