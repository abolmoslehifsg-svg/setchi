-- DESTRUCTIVE: removes all users' favourite outfits and saved looks. Back up first.
drop function if exists public.replace_my_cart(jsonb);
drop table if exists public.user_saved_looks;
drop table if exists public.user_outfit_favorites;
delete from public.app_migrations where name = '20261232_customer_account_data';
