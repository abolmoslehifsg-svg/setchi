-- SETCHI 20261228 — seller system security hardening (forward migration; additive and re-runnable).
-- Requires 20261227_seller_system.sql. Does not touch rows. Findings: see SECURITY_AUDIT.md (F-01, F-02, F-03, F-05, F-06, F-10).
--   F-01  direct INSERT as pending_review/active/...; direct draft -> pending_review without category/image/active variant
--   F-02  external_ref forged on INSERT
--   F-03  unpaid + cancelled-unpaid orders visible to sellers (RPCs, and direct seller_orders/order_items reads)
--   F-05  product_images rows with arbitrary URL / another seller's storage path via direct API writes
--   F-06  admin approval of an incomplete product
--   F-10  RLS helper functions executable through PUBLIC (made explicit: anon + authenticated only)

-- ---------- F-01 / F-02: products guard ----------
create or replace function public.products_guard_seller_changes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated');
begin
  if not api or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    -- Direct inserts only create empty drafts; submitting for review goes through seller_save_product (or a validated UPDATE below).
    if new.status <> 'draft' then raise exception 'sellers can only create draft products directly; use seller_save_product to submit' using errcode = '42501'; end if;
    if new.external_ref is not null then raise exception 'external_ref can not be set by sellers' using errcode = '42501'; end if;
    new.review_note := null;
    return new;
  end if;
  if new.seller_id is distinct from old.seller_id or new.external_ref is distinct from old.external_ref then
    raise exception 'seller_id and external_ref can not be changed' using errcode = '42501';
  end if;
  if new.review_note is distinct from old.review_note then
    raise exception 'review_note can only be set by an admin' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (
    (old.status::text || '>' || new.status::text) = any (array[
      'draft>pending_review', 'draft>inactive', 'pending_review>draft', 'pending_review>inactive',
      'rejected>draft', 'rejected>pending_review', 'rejected>inactive',
      'active>inactive', 'active>pending_review', 'inactive>draft', 'inactive>pending_review'])
  ) then
    raise exception 'status change % -> % is not allowed for sellers', old.status, new.status using errcode = '42501';
  end if;
  -- a seller-initiated SUBMISSION (not the automatic demotion of a live product) must be complete
  if new.status = 'pending_review' and old.status in ('draft', 'rejected', 'inactive') then
    if char_length(btrim(new.title_fa)) < 2 then raise exception 'نام محصول لازم است' using errcode = '22023'; end if;
    if new.category_id is null then raise exception 'برای ارسال به بازبینی، دسته را انتخاب کن' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_images i where i.product_id = new.id) then raise exception 'برای ارسال به بازبینی حداقل یک عکس لازم است' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_variants v where v.product_id = new.id and v.is_active and v.price > 0) then raise exception 'برای ارسال به بازبینی حداقل یک واریانت فعال لازم است' using errcode = '22023'; end if;
  end if;
  if old.status = 'active' and new.status = 'active' and (
       (new.title, new.title_fa, new.description, new.description_fa, new.fabric, new.category_id, new.brand_id, new.tags)
       is distinct from
       (old.title, old.title_fa, old.description, old.description_fa, old.fabric, old.category_id, old.brand_id, old.tags)) then
    new.status := 'pending_review'; -- identity change of a live product needs a new review
  end if;
  return new;
end $$;

-- ---------- F-05: image rows written through the API ----------
create or replace function public.images_guard_seller_changes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated'); pid uuid; owner_shop uuid;
begin
  if tg_op = 'DELETE' then pid := old.product_id; else pid := new.product_id; end if;
  if api and not public.is_admin() then
    if tg_op = 'UPDATE' and new.product_id is distinct from old.product_id then
      raise exception 'an image can not be moved to another product' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' or (tg_op = 'UPDATE' and (new.url is distinct from old.url or new.storage_path is distinct from old.storage_path)) then
      if new.url is null or char_length(new.url) > 2048 or new.url !~ '^(https://|/)[^[:space:]]+$' then
        raise exception 'invalid image URL' using errcode = '22023';
      end if;
      if new.storage_path is not null then
        select p.seller_id into owner_shop from public.products p where p.id = new.product_id;
        if owner_shop is null or new.storage_path !~ ('^sellers/' || owner_shop::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
          raise exception 'storage_path must be inside the product owner''s folder' using errcode = '22023';
        end if;
      end if;
    end if;
    update public.products set status = 'pending_review', updated_at = now() where id = pid and status = 'active';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

-- ---------- F-03: what a seller may see of an order ----------
-- Visible = the parent order was PAID at some point: paid, processing, partially_shipped, shipped, delivered, refunded,
-- partially_refunded. Hidden = pending_payment and cancelled (cancel_order/expire_pending_orders only ever cancel UNPAID orders).
-- A whitelist, so a future enum value is hidden until it is deliberately added.
create or replace function public._order_is_paid_state(p_order uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  -- answers only for orders the CALLER sells in (nothing is revealed about anyone else's order)
  select exists (select 1 from public.orders o join public.seller_orders so on so.order_id = o.id
    where o.id = p_order and public.owns_seller(so.seller_id)
    and o.status::text in ('paid', 'processing', 'partially_shipped', 'shipped', 'delivered', 'refunded', 'partially_refunded'));
$$;
revoke all on function public._order_is_paid_state(uuid) from public;
grant execute on function public._order_is_paid_state(uuid) to anon, authenticated; -- evaluated inside RLS policies as the caller

drop policy if exists seller_orders_party on public.seller_orders;
create policy seller_orders_party on public.seller_orders
  for select using (
    public.is_admin()
    or (public.owns_seller(seller_id) and public._order_is_paid_state(order_id))
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

drop policy if exists order_items_party on public.order_items;
create policy order_items_party on public.order_items
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
    or exists (
      select 1 from public.seller_orders so
      where so.id = seller_order_id and public.owns_seller(so.seller_id) and public._order_is_paid_state(so.order_id)
    )
  );

create or replace function public.seller_list_orders(p_status text default null, p_limit int default 20, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid := public._seller_ctx(); lim int := least(greatest(coalesce(p_limit, 20), 1), 100); off int := greatest(coalesce(p_offset, 0), 0);
  st text := nullif(btrim(coalesce(p_status, '')), ''); res jsonb;
begin
  if st is not null and st not in ('pending', 'accepted', 'preparing', 'shipped', 'delivered', 'cancelled', 'refunded') then raise exception 'وضعیت نامعتبر' using errcode = '22023'; end if;
  with base as (
    select so.id, o.order_code, o.created_at, so.status::text as status, o.status::text as order_status,
      so.items_subtotal, so.commission_pct, so.commission_amount, so.seller_net,
      (select coalesce(jsonb_agg(jsonb_build_object('title_fa', oi.product_title_fa, 'size', oi.size, 'color', oi.color,
          'quantity', oi.quantity, 'unit_price', oi.unit_price, 'line_total', oi.line_total) order by oi.id), '[]'::jsonb)
         from public.order_items oi where oi.seller_order_id = so.id) as items,
      (select jsonb_build_object('carrier', sh.carrier, 'tracking_code', sh.tracking_code, 'shipped_at', sh.shipped_at)
         from public.shipments sh where sh.seller_order_id = so.id) as shipment
    from public.seller_orders so join public.orders o on o.id = so.order_id
    where so.seller_id = sid and o.status::text in ('paid', 'processing', 'partially_shipped', 'shipped', 'delivered', 'refunded', 'partially_refunded') and (st is null or so.status::text = st)
  ), ranked as (select b.*, row_number() over (order by b.created_at desc, b.id) rn from base b)
  select jsonb_build_object('total', (select count(*) from base),
    'rows', coalesce(jsonb_agg(to_jsonb(r) - 'rn' order by r.rn) filter (where r.rn > off and r.rn <= off + lim), '[]'::jsonb))
  into res from ranked r;
  return res;
end $$;

create or replace function public.seller_dashboard_stats(p_low_stock int default 3) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid := public._seller_ctx(); res jsonb;
  paid_states constant text[] := array['paid', 'processing', 'partially_shipped', 'shipped', 'delivered', 'partially_refunded'];
begin
  select jsonb_build_object(
    'products', jsonb_build_object(
      'total', count(*), 'draft', count(*) filter (where status = 'draft'), 'pending_review', count(*) filter (where status = 'pending_review'),
      'active', count(*) filter (where status = 'active'), 'inactive', count(*) filter (where status = 'inactive'),
      'rejected', count(*) filter (where status = 'rejected'))) into res
  from public.products where seller_id = sid;

  res := res || jsonb_build_object('inventory', (
    select jsonb_build_object(
      'available_all', coalesce(sum(greatest(0, n.quantity - n.reserved)), 0)::bigint,
      'available_sellable', coalesce(sum(greatest(0, n.quantity - n.reserved)) filter (where p.status = 'active'), 0)::bigint,
      'reserved', coalesce(sum(n.reserved), 0)::bigint)
    from public.product_variants v join public.products p on p.id = v.product_id join public.inventory n on n.variant_id = v.id
    where p.seller_id = sid and v.is_active));

  res := res || jsonb_build_object('orders', (
    select jsonb_build_object(
      'total', count(*) filter (where o.status::text = any (paid_states || array['refunded'])),
      'action_required', count(*) filter (where so.status in ('pending', 'accepted', 'preparing') and o.status::text in ('paid', 'processing', 'partially_shipped')),
      'partially_refunded', count(*) filter (where o.status = 'partially_refunded'))
    from public.seller_orders so join public.orders o on o.id = so.order_id where so.seller_id = sid));

  res := res || jsonb_build_object('sales', (
    select jsonb_build_object(
      'gross_irr', coalesce(sum(so.items_subtotal), 0), 'commission_irr', coalesce(sum(so.commission_amount), 0),
      'net_irr', coalesce(sum(so.seller_net), 0), 'orders_counted', count(*))
    from public.seller_orders so join public.orders o on o.id = so.order_id
    where so.seller_id = sid and so.status not in ('cancelled', 'refunded') and o.status::text = any (paid_states)));

  res := res || jsonb_build_object('best_sellers', coalesce((
    select jsonb_agg(t order by t.quantity desc, t.revenue_irr desc) from (
      select p.id as product_id, p.title_fa, sum(oi.quantity)::int as quantity, sum(oi.line_total) as revenue_irr
      from public.order_items oi join public.seller_orders so on so.id = oi.seller_order_id join public.orders o on o.id = so.order_id
        join public.product_variants v on v.id = oi.variant_id join public.products p on p.id = v.product_id
      where so.seller_id = sid and so.status not in ('cancelled', 'refunded') and o.status::text = any (paid_states)
      group by p.id, p.title_fa order by 3 desc, 4 desc limit 5) t), '[]'::jsonb));

  res := res || jsonb_build_object('low_stock', coalesce((
    select jsonb_agg(t order by t.available, t.title_fa) from (
      select p.id as product_id, p.title_fa, v.size, v.color, greatest(0, n.quantity - n.reserved) as available
      from public.product_variants v join public.products p on p.id = v.product_id join public.inventory n on n.variant_id = v.id
      where p.seller_id = sid and v.is_active and p.status <> 'inactive' and n.quantity - n.reserved <= greatest(coalesce(p_low_stock, 3), 0)
      order by 5, 2 limit 10) t), '[]'::jsonb));

  res := res || jsonb_build_object('recent_orders', coalesce((
    select jsonb_agg(t order by t.created_at desc) from (
      select so.id, o.order_code, o.created_at, so.status::text as status, so.items_subtotal
      from public.seller_orders so join public.orders o on o.id = so.order_id
      where so.seller_id = sid and o.status::text in ('paid', 'processing', 'partially_shipped', 'shipped', 'delivered', 'refunded', 'partially_refunded') order by o.created_at desc limit 8) t), '[]'::jsonb));
  return res;
end $$;

-- ---------- F-06: admin approval requires a complete product ----------
create or replace function public.admin_review_product(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur public.product_status; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public._admin_guard();
  select p.status into cur from public.products p where p.id = p_id for update;
  if cur is null then raise exception 'محصول پیدا نشد' using errcode = 'P0002'; end if;
  if cur <> 'pending_review' then raise exception 'فقط محصول در انتظار بازبینی قابل تأیید/رد است' using errcode = '22023'; end if;
  if p_approve then
    -- a product must be complete to go live, whatever path put it in the queue
    if not exists (select 1 from public.products p where p.id = p_id and p.category_id is not null) then raise exception 'برای تأیید، دسته‌ی محصول باید انتخاب شده باشد' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_images i where i.product_id = p_id) then raise exception 'برای تأیید، محصول باید حداقل یک عکس داشته باشد' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_variants v where v.product_id = p_id and v.is_active and v.price > 0) then raise exception 'برای تأیید، حداقل یک واریانت فعال با قیمت لازم است' using errcode = '22023'; end if;
    perform public.admin_set_product_status(p_id, 'active');
    update public.products set review_note = null where id = p_id;
  else
    if note is null or char_length(note) > 500 then raise exception 'دلیل رد باید ۱ تا ۵۰۰ نویسه باشد' using errcode = '22023'; end if;
    update public.products set status = 'rejected', review_note = note, updated_at = now() where id = p_id;
    insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
    values (auth.uid(), 'product.review.reject', 'product', p_id::text, jsonb_build_object('note', note));
  end if;
  return jsonb_build_object('product_id', p_id, 'status', case when p_approve then 'active' else 'rejected' end);
end $$;

-- ---------- F-10: RLS helper functions: explicit grants instead of the implicit PUBLIC grant ----------
revoke all on function public.is_admin(), public.is_not_banned(), public.my_is_banned(), public.my_role(),
  public.owns_seller(uuid), public.seller_is_approved(uuid), public.seller_is_listed(uuid) from public;
grant execute on function public.is_admin(), public.is_not_banned(), public.my_is_banned(), public.my_role(),
  public.owns_seller(uuid), public.seller_is_approved(uuid), public.seller_is_listed(uuid) to anon, authenticated;

revoke all on function public.seller_list_orders(text, int, int), public.seller_dashboard_stats(int),
  public.admin_review_product(uuid, boolean, text) from public, anon;
grant execute on function public.seller_list_orders(text, int, int), public.seller_dashboard_stats(int),
  public.admin_review_product(uuid, boolean, text) to authenticated;

insert into public.app_migrations (name) values ('20261228_seller_security_hardening') on conflict do nothing;
