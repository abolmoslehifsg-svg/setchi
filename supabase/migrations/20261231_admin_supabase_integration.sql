-- Admin panel: real Supabase persistence for dashboard statistics, seller approval, order overview, team roles, visit counting,
-- outfits and public comments. Additive and re-runnable. Requires 20261229_cms_foundation.sql (uses _cms_guard()).
--   * admin_audit_log                 who changed what (seller status, roles); admin read only.
--   * admin_dashboard_stats()         ADMIN-only aggregates from the real tables (no client-side counters).
--   * admin_list_sellers / admin_set_seller_status      seller approval (status/commission), audited.
--   * admin_list_orders               read-only order overview (no addresses / no payment payloads).
--   * admin_list_team / admin_set_user_role              owner (super_admin) only; never touches sellers or other super_admins.
--   * site_visits + record_visit()    privacy-light visit counting: one row per anonymous random visitor id per day.
--   * site_outfits                    admin-edited outfits (public read, admin write) replacing browser-local storage.
--   * style_comments / style_comment_votes (+ comment_vote_counts)   public comments with real accounts; owner/admin delete.

create table if not exists public.admin_audit_log (
  id bigserial primary key,
  actor uuid not null,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;
drop policy if exists admin_audit_read on public.admin_audit_log;
create policy admin_audit_read on public.admin_audit_log for select using (public.is_admin());
revoke all on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;

-- ---------- visits ----------
create table if not exists public.site_visits (
  visit_day date not null default current_date,
  visitor text not null check (visitor ~ '^[A-Za-z0-9_-]{16,64}$'),
  first_seen timestamptz not null default now(),
  primary key (visit_day, visitor)
);
alter table public.site_visits enable row level security; -- no policies: nobody reads/writes directly
revoke all on public.site_visits from anon, authenticated;

create or replace function public.record_visit(p_visitor text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_visitor is null or p_visitor !~ '^[A-Za-z0-9_-]{16,64}$' then return; end if;
  insert into public.site_visits (visitor) values (p_visitor) on conflict do nothing;
end $$;

-- ---------- dashboard ----------
create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  perform public._cms_guard();
  select jsonb_build_object(
    'products', jsonb_build_object('total', (select count(*) from public.products), 'active', (select count(*) from public.products where status = 'active')),
    'sellers', jsonb_build_object('approved', (select count(*) from public.sellers where status = 'approved'),
                                  'pending', (select count(*) from public.sellers where status = 'pending')),
    'orders', jsonb_build_object(
      'total', (select count(*) from public.orders),
      'pending_payment', (select count(*) from public.orders where status = 'pending_payment'),
      -- revenue counts orders that are paid and not refunded/cancelled; partial refunds are NOT netted (no refund flow exists yet)
      'paid_count', (select count(*) from public.orders where status::text in ('paid','processing','partially_shipped','shipped','delivered')),
      'revenue_irr', coalesce((select sum(grand_total) from public.orders where status::text in ('paid','processing','partially_shipped','shipped','delivered')), 0)),
    'inventory_units', coalesce((select sum(greatest(i.quantity - i.reserved, 0)) from public.inventory i
                                 join public.product_variants v on v.id = i.variant_id where v.is_active), 0),
    'visits', jsonb_build_object(
      'today', (select count(*) from public.site_visits where visit_day = current_date),
      'last24h', (select count(*) from public.site_visits where first_seen > now() - interval '24 hours'),
      'last7d', (select count(distinct visitor) from public.site_visits where visit_day > current_date - 7),
      'last30d', (select count(distinct visitor) from public.site_visits where visit_day > current_date - 30)),
    'recent_orders', coalesce((select jsonb_agg(x) from (select id, order_code, status, grand_total, created_at from public.orders order by created_at desc limit 8) x), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(x) from (
        select oi.product_title_fa as title, sum(oi.quantity)::int as qty, sum(oi.line_total) as total
        from public.order_items oi join public.orders o on o.id = oi.order_id
        where o.status::text in ('paid','processing','partially_shipped','shipped','delivered')
        group by oi.product_title_fa order by sum(oi.line_total) desc limit 8) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- ---------- sellers ----------
create or replace function public.admin_list_sellers(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  if p_status is not null and p_status not in ('pending','approved','rejected','suspended') then raise exception 'invalid status' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select s.id, s.shop_name, s.slug, s.status, s.commission_pct, s.city, s.phone, s.created_at,
           (select count(*) from public.products p where p.seller_id = s.id) as product_count
    from public.sellers s where p_status is null or s.status::text = p_status limit 500) x), '[]'::jsonb);
end $$;

create or replace function public.admin_set_seller_status(p_id uuid, p_status text, p_commission numeric default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); old public.sellers;
begin
  if p_status not in ('pending','approved','rejected','suspended') then raise exception 'invalid status' using errcode = '22023'; end if;
  if p_commission is not null and (p_commission < 0 or p_commission > 100) then raise exception 'commission must be between 0 and 100' using errcode = '22023'; end if;
  select * into old from public.sellers where id = p_id for update;
  if not found then raise exception 'seller not found' using errcode = 'P0002'; end if;
  update public.sellers set status = p_status::public.seller_status, commission_pct = coalesce(p_commission, commission_pct), updated_at = now() where id = p_id;
  insert into public.admin_audit_log (actor, action, target, detail) values (uid, 'seller.status', p_id::text,
    jsonb_build_object('from', old.status, 'to', p_status, 'commission_from', old.commission_pct, 'commission_to', coalesce(p_commission, old.commission_pct)));
  return jsonb_build_object('id', p_id, 'status', p_status);
end $$;

-- ---------- orders (read-only overview) ----------
create or replace function public.admin_list_orders(p_status text default null, p_limit int default 30, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare total bigint;
begin
  perform public._cms_guard();
  if p_status is not null and p_status not in ('pending_payment','paid','processing','partially_shipped','shipped','delivered','cancelled','refunded','partially_refunded') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select count(*) into total from public.orders where p_status is null or status::text = p_status;
  return jsonb_build_object('total', total, 'orders', coalesce((select jsonb_agg(x) from (
    select o.id, o.order_code, o.status, o.grand_total, o.created_at, pr.display_name as customer,
           (select count(*) from public.order_items i where i.order_id = o.id)::int as item_count,
           (select count(*) from public.seller_orders so where so.order_id = o.id)::int as seller_count
    from public.orders o left join public.profiles pr on pr.id = o.user_id
    where p_status is null or o.status::text = p_status
    order by o.created_at desc limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x), '[]'::jsonb));
end $$;

-- ---------- team / roles ----------
create or replace function public.admin_list_team() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._cms_guard();
  return coalesce((select jsonb_agg(x order by x.created_at) from (
    select p.id, p.role, p.display_name, u.email, p.is_banned, p.created_at
    from public.profiles p left join auth.users u on u.id = p.id
    where p.role::text in ('admin','super_admin','support_agent','logistics_manager')) x), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_role(p_user uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); cur public.user_role;
begin
  if (select role from public.profiles where id = uid) <> 'super_admin' then raise exception 'only the owner (super_admin) can change roles' using errcode = '42501'; end if;
  if p_role not in ('customer','admin','support_agent','logistics_manager') then raise exception 'role % cannot be assigned here', p_role using errcode = '22023'; end if;
  if p_user = uid then raise exception 'you cannot change your own role' using errcode = '42501'; end if;
  select role into cur from public.profiles where id = p_user for update;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;
  if cur in ('super_admin','seller') then raise exception 'the role % cannot be changed here', cur using errcode = '42501'; end if;
  update public.profiles set role = p_role::public.user_role, updated_at = now() where id = p_user;
  insert into public.admin_audit_log (actor, action, target, detail) values (uid, 'user.role', p_user::text, jsonb_build_object('from', cur, 'to', p_role));
  return jsonb_build_object('id', p_user, 'role', p_role);
end $$;

-- ---------- outfits ----------
create table if not exists public.site_outfits (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_outfits_data_ok check (
    jsonb_typeof(data) = 'object' and data->>'id' = id and octet_length(data::text) <= 800000
    and coalesce(data->>'titleFa', '') <> '' and char_length(data->>'titleFa') <= 200
    and (data->>'image' is null or data->>'image' = '' or data->>'image' ~ '^(https://[^[:space:]]+|/[^[:space:]/][^[:space:]]*|data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$')
    and jsonb_typeof(coalesce(data->'items', '[]'::jsonb)) = 'array')
);
alter table public.site_outfits enable row level security;
drop policy if exists site_outfits_read on public.site_outfits;
drop policy if exists site_outfits_admin on public.site_outfits;
create policy site_outfits_read on public.site_outfits for select using (true);
create policy site_outfits_admin on public.site_outfits for all using (public.is_admin() and public.is_not_banned()) with check (public.is_admin() and public.is_not_banned());
revoke all on public.site_outfits from anon, authenticated;
grant select on public.site_outfits to anon, authenticated;
grant insert, update, delete on public.site_outfits to authenticated;

-- ---------- comments ----------
create table if not exists public.style_comments (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('outfit','product')),
  target_id text not null check (char_length(target_id) between 1 and 128),
  parent_id uuid references public.style_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  body text not null check (char_length(body) between 2 and 1000 and body !~ '[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]'),
  created_at timestamptz not null default now()
);
create index if not exists style_comments_target_idx on public.style_comments (target_type, target_id, created_at);
create table if not exists public.style_comment_votes (
  comment_id uuid not null references public.style_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  vote smallint not null check (vote in (1, -1)),
  primary key (comment_id, user_id)
);
alter table public.style_comments enable row level security;
alter table public.style_comment_votes enable row level security;
drop policy if exists style_comments_read on public.style_comments;
drop policy if exists style_comments_insert on public.style_comments;
drop policy if exists style_comments_delete on public.style_comments;
create policy style_comments_read on public.style_comments for select using (true);
create policy style_comments_insert on public.style_comments for insert with check (
  user_id = auth.uid() and public.is_not_banned()
  and (parent_id is null or exists (select 1 from public.style_comments p where p.id = style_comments.parent_id and p.target_type = style_comments.target_type and p.target_id = style_comments.target_id)));
create policy style_comments_delete on public.style_comments for delete using ((user_id = auth.uid() and public.is_not_banned()) or public.is_admin());
drop policy if exists style_votes_own on public.style_comment_votes;
create policy style_votes_own on public.style_comment_votes for all
  using ((user_id = auth.uid() and public.is_not_banned()) or public.is_admin())
  with check (user_id = auth.uid() and public.is_not_banned());
revoke all on public.style_comments, public.style_comment_votes from anon, authenticated;
grant select on public.style_comments to anon, authenticated;
grant insert, delete on public.style_comments to authenticated;
grant select, insert, update, delete on public.style_comment_votes to authenticated;

create or replace function public.comment_vote_counts(p_target_type text, p_target_id text) returns table (comment_id uuid, likes int, dislikes int)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, (count(*) filter (where v.vote = 1))::int, (count(*) filter (where v.vote = -1))::int
  from public.style_comments c left join public.style_comment_votes v on v.comment_id = c.id
  where c.target_type = p_target_type and c.target_id = p_target_id group by c.id;
$$;

-- ---------- grants ----------
revoke all on function public.record_visit(text) from public;
grant execute on function public.record_visit(text) to anon, authenticated;
revoke all on function public.comment_vote_counts(text, text) from public;
grant execute on function public.comment_vote_counts(text, text) to anon, authenticated;
revoke all on function public.admin_dashboard_stats(), public.admin_list_sellers(text), public.admin_list_orders(text, int, int), public.admin_list_team() from public, anon;
revoke all on function public.admin_set_seller_status(uuid, text, numeric), public.admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.admin_dashboard_stats(), public.admin_list_sellers(text), public.admin_list_orders(text, int, int), public.admin_list_team(),
  public.admin_set_seller_status(uuid, text, numeric), public.admin_set_user_role(uuid, text) to authenticated;

insert into public.app_migrations (name) values ('20261231_admin_supabase_integration') on conflict do nothing;
