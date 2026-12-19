-- Style Advisor: the customer's own style profile (+ one optional photo) stored on their account, so every device shows the same data.
-- PRIVATE by design: body measurements and a photo are personal data.
--   * table  public.style_profiles : one row per user, readable/writable ONLY by that user (RLS), never by anon, never by admins through the API
--   * bucket style-photos          : PRIVATE, one object per user at '<user_id>/photo', owner-only policies, 5 MB, jpeg/png/webp
-- Nothing here is analysed: the photo is only stored and shown back to its owner (signed URL, short lived).
-- Re-runnable (if not exists / drop policy if exists).

create table if not exists public.style_profiles (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  profile    jsonb not null default '{}'::jsonb,
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint style_profiles_profile_is_object check (jsonb_typeof(profile) = 'object'),
  constraint style_profiles_profile_size check (pg_column_size(profile) <= 4096),
  -- the only allowed photo location is the owner's own fixed path (also what the storage policies allow)
  constraint style_profiles_photo_path check (photo_path is null or photo_path = user_id::text || '/photo')
);

create or replace function public.style_profiles_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists style_profiles_touch on public.style_profiles;
create trigger style_profiles_touch before update on public.style_profiles for each row execute function public.style_profiles_touch();

alter table public.style_profiles enable row level security;
alter table public.style_profiles force row level security;
revoke all on public.style_profiles from anon, public;
grant select, insert, update, delete on public.style_profiles to authenticated;

drop policy if exists style_profiles_own_select on public.style_profiles;
drop policy if exists style_profiles_own_insert on public.style_profiles;
drop policy if exists style_profiles_own_update on public.style_profiles;
drop policy if exists style_profiles_own_delete on public.style_profiles;
create policy style_profiles_own_select on public.style_profiles for select to authenticated using (user_id = auth.uid());
create policy style_profiles_own_insert on public.style_profiles for insert to authenticated with check (user_id = auth.uid());
create policy style_profiles_own_update on public.style_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy style_profiles_own_delete on public.style_profiles for delete to authenticated using (user_id = auth.uid());

-- ---------- Storage bucket + policies (only where Supabase Storage exists) ----------
do $do$ begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found: bucket style-photos and its policies were NOT created';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('style-photos', 'style-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

  drop policy if exists style_photos_own_select on storage.objects;
  drop policy if exists style_photos_own_insert on storage.objects;
  drop policy if exists style_photos_own_update on storage.objects;
  drop policy if exists style_photos_own_delete on storage.objects;
  create policy style_photos_own_select on storage.objects for select to authenticated
    using (bucket_id = 'style-photos' and name = auth.uid()::text || '/photo');
  create policy style_photos_own_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'style-photos' and name = auth.uid()::text || '/photo');
  create policy style_photos_own_update on storage.objects for update to authenticated
    using (bucket_id = 'style-photos' and name = auth.uid()::text || '/photo')
    with check (bucket_id = 'style-photos' and name = auth.uid()::text || '/photo');
  create policy style_photos_own_delete on storage.objects for delete to authenticated
    using (bucket_id = 'style-photos' and name = auth.uid()::text || '/photo');
end $do$;

insert into public.app_migrations (name) values ('20261226_style_advisor_profiles') on conflict do nothing;
