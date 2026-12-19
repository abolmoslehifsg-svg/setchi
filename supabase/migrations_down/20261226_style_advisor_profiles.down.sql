-- Manual rollback of 20261226_style_advisor_profiles.sql (NOT run automatically; keep outside supabase/migrations/).
-- WARNING: drops every saved style profile. Photos in the bucket 'style-photos' are NOT deleted by SQL
-- (Supabase blocks deleting storage rows from SQL): empty and remove the bucket in the dashboard if you want them gone.
do $do$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists style_photos_own_select on storage.objects;
    drop policy if exists style_photos_own_insert on storage.objects;
    drop policy if exists style_photos_own_update on storage.objects;
    drop policy if exists style_photos_own_delete on storage.objects;
  end if;
end $do$;
drop table if exists public.style_profiles;
drop function if exists public.style_profiles_touch();
delete from public.app_migrations where name = '20261226_style_advisor_profiles';
