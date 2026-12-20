-- Seller system (Seller Center): product workflow, review, seller-only reads, storage. Additive and re-runnable.
-- Requires schema.sql, rls.sql, commerce.sql and migrations up to 20261226 (admin products: _admin_guard, admin_set_product_status).
--
-- Security model
--  * Seller identity is ALWAYS derived from auth.uid() -> sellers.owner_id (approved, profile not banned). Nothing in a payload can
--    name another seller; roles are read from public.profiles (never from user metadata).
--  * Sellers write products through seller_save_product() (one transaction: product + images + variants + stock). The older
--    direct-table policies stay (existing tests/clients), but triggers now close their holes:
--      - a seller can never change seller_id, review_note or external_ref, and can never set a status that means "approved";
--      - editing identity fields (title, description, category, brand, tags) of an ACTIVE product, or its price / SKU / size /
--        colour / images, moves it back to pending_review (it leaves the storefront until an admin approves again);
--      - stock quantity edits and deactivating a single variant stay free (no moderation needed).
--  * Only admin_review_product() / admin_set_product_status() (database admin role) can make a product active or rejected.
--  * Sellers read orders through seller_list_orders(): own seller_orders only, paid orders only, NO customer data (no address,
--    name, phone). Stats come from seller_dashboard_stats(): real stored amounts, nothing recomputed from assumptions.
--  * Storage: sellers may write only under product-images/sellers/<own seller id>/ .

alter table public.products add column if not exists review_note text;

-- ---------- helpers ----------
create or replace function public.my_approved_seller_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id from public.sellers s
  where s.owner_id = auth.uid() and s.status = 'approved' and public.is_not_banned();
$$;
revoke all on function public.my_approved_seller_id() from public, anon;
grant execute on function public.my_approved_seller_id() to authenticated;

create or replace function public._seller_ctx() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  sid := public.my_approved_seller_id();
  if sid is null then raise exception 'approved seller account required' using errcode = '42501'; end if;
  return sid;
end $$;
revoke all on function public._seller_ctx() from public, anon, authenticated;

-- ---------- guards on direct table writes (invoker functions: they only restrict API callers who are not admins) ----------
create or replace function public.products_guard_seller_changes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated');
begin
  if not api or public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending_review') then raise exception 'sellers can only create draft or pending_review products' using errcode = '42501'; end if;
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
  if old.status = 'active' and new.status = 'active' and (
       (new.title, new.title_fa, new.description, new.description_fa, new.fabric, new.category_id, new.brand_id, new.tags)
       is distinct from
       (old.title, old.title_fa, old.description, old.description_fa, old.fabric, old.category_id, old.brand_id, old.tags)) then
    new.status := 'pending_review'; -- identity change of a live product needs a new review
  end if;
  return new;
end $$;
drop trigger if exists products_guard_seller_changes on public.products;
create trigger products_guard_seller_changes before insert or update on public.products
  for each row execute function public.products_guard_seller_changes();

create or replace function public.variants_guard_seller_changes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated'); pid uuid; sensitive boolean;
begin
  if not api or public.is_admin() then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then pid := old.product_id; else pid := new.product_id; end if;
  if tg_op = 'UPDATE' and new.product_id is distinct from old.product_id then
    raise exception 'a variant can not be moved to another product' using errcode = '42501';
  end if;
  sensitive := case when tg_op in ('INSERT', 'DELETE') then true
    else (new.price, new.compare_at_price, new.size, new.color, new.sku) is distinct from (old.price, old.compare_at_price, old.size, old.color, old.sku) end;
  if sensitive then
    -- invoker context: allowed by products_seller_update (owner, pending_review) and by the products guard (active -> pending_review)
    update public.products set status = 'pending_review', updated_at = now() where id = pid and status = 'active';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
drop trigger if exists variants_guard_seller_changes on public.product_variants;
create trigger variants_guard_seller_changes before insert or update or delete on public.product_variants
  for each row execute function public.variants_guard_seller_changes();

create or replace function public.images_guard_seller_changes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare api boolean := current_user in ('anon', 'authenticated'); pid uuid;
begin
  if tg_op = 'DELETE' then pid := old.product_id; else pid := new.product_id; end if;
  if api and not public.is_admin() then
    update public.products set status = 'pending_review', updated_at = now() where id = pid and status = 'active';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
drop trigger if exists images_guard_seller_changes on public.product_images;
create trigger images_guard_seller_changes before insert or update or delete on public.product_images
  for each row execute function public.images_guard_seller_changes();

-- 'inactive' is a state a seller may set on their own product (deactivate); the trigger above limits which moves are legal.
drop policy if exists products_seller_update on public.products;
create policy products_seller_update on public.products
  for update
  using (public.owns_seller(seller_id) or public.is_admin())
  with check (
    public.is_admin()
    or (public.is_not_banned() and public.seller_is_approved(seller_id) and status in ('draft', 'pending_review', 'rejected', 'inactive'))
  );

-- ---------- seller_save_product ----------
-- p_product: { id?, title_fa, title?, description_fa?, description?, category_slug?, brand_slug?, tags[], submit?: boolean,
--              images:[{url, storage_path}], variants:[{size, color, sku?, price_irr, compare_at_price_irr?, quantity, is_active?}] }
-- Money is IRR (bigint). Variants omitted from the payload are DEACTIVATED, never deleted (order history stays intact).
create or replace function public.seller_save_product(p_product jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  sid uuid := public._seller_ctx();
  pid uuid; old public.products%rowtype; is_new boolean; st public.product_status; submit boolean;
  t_fa text; t_en text; d_fa text; d_en text; tags_arr text[]; cid uuid; bid uuid; v_slug text;
  var jsonb; img jsonb; ix int := 0; nvars int; n_active int := 0; seen text[] := '{}'; key text;
  v_sz text; v_col text; v_price bigint; v_cmp bigint; v_q int; v_sku text; vid uuid; ov public.product_variants%rowtype; inv public.inventory%rowtype;
  sensitive boolean := false; old_paths text[]; new_paths text[] := '{}'; new_urls text[] := '{}'; old_urls text[]; v_path text; v_url text;
  removed text[]; n_images int;
begin
  if p_product is null or jsonb_typeof(p_product) <> 'object' then raise exception 'product payload must be an object' using errcode = '22023'; end if;
  if p_product ? 'seller_id' and nullif(p_product->>'seller_id', '') is not null and (p_product->>'seller_id') <> sid::text then
    raise exception 'seller_id does not belong to the caller' using errcode = '42501';
  end if;

  begin pid := nullif(p_product->>'id', '')::uuid; exception when others then raise exception 'شناسه‌ی محصول نامعتبر است' using errcode = '22023'; end;
  is_new := pid is null;
  if is_new then pid := gen_random_uuid();
  else
    select * into old from public.products p where p.id = pid and p.seller_id = sid for update;
    if not found then raise exception 'محصول پیدا نشد' using errcode = 'P0002'; end if; -- same answer for "not yours"
  end if;

  t_fa := btrim(coalesce(p_product->>'title_fa', ''));
  t_en := coalesce(nullif(btrim(coalesce(p_product->>'title', '')), ''), t_fa);
  d_fa := btrim(coalesce(p_product->>'description_fa', ''));
  d_en := btrim(coalesce(p_product->>'description', ''));
  if char_length(t_fa) < 2 or char_length(t_fa) > 120 then raise exception 'نام فارسی باید ۲ تا ۱۲۰ نویسه باشد' using errcode = '22023'; end if;
  if char_length(t_en) > 120 then raise exception 'نام انگلیسی بیش از ۱۲۰ نویسه است' using errcode = '22023'; end if;
  if char_length(d_fa) > 2000 or char_length(d_en) > 2000 then raise exception 'توضیحات بیش از ۲۰۰۰ نویسه است' using errcode = '22023'; end if;
  submit := coalesce((p_product->>'submit')::boolean, false);

  v_slug := nullif(btrim(coalesce(p_product->>'category_slug', '')), '');
  if v_slug is not null then
    select c.id into cid from public.categories c where c.slug = v_slug;
    if cid is null then raise exception 'دسته پیدا نشد: %', v_slug using errcode = '22023'; end if;
  end if;
  v_slug := nullif(btrim(coalesce(p_product->>'brand_slug', '')), '');
  if v_slug is not null then
    select b.id into bid from public.brands b where b.slug = v_slug;
    if bid is null then raise exception 'برند پیدا نشد: %', v_slug using errcode = '22023'; end if;
  end if;

  if p_product->'tags' is null or jsonb_typeof(p_product->'tags') = 'null' then tags_arr := '{}';
  elsif jsonb_typeof(p_product->'tags') <> 'array' or jsonb_array_length(p_product->'tags') > 20 then
    raise exception 'tags must be an array of at most 20 items' using errcode = '22023';
  else
    select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}') into tags_arr from jsonb_array_elements_text(p_product->'tags') x;
    if exists (select 1 from unnest(tags_arr) t where char_length(t) > 40) then raise exception 'برچسب بیش از ۴۰ نویسه است' using errcode = '22023'; end if;
  end if;

  if jsonb_typeof(p_product->'variants') <> 'array' then raise exception 'variants must be an array' using errcode = '22023'; end if;
  nvars := jsonb_array_length(p_product->'variants');
  if nvars < 1 or nvars > 100 then raise exception 'تعداد واریانت باید ۱ تا ۱۰۰ باشد' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p_product->'images'), 'array') <> 'array' then raise exception 'images must be an array' using errcode = '22023'; end if;
  n_images := jsonb_array_length(coalesce(p_product->'images', '[]'::jsonb));
  if n_images > 8 then raise exception 'حداکثر ۸ عکس مجاز است' using errcode = '22023'; end if;

  -- images: every file must live under THIS seller's folder, so one seller can never reference (or later delete) another's files
  for img in select * from jsonb_array_elements(coalesce(p_product->'images', '[]'::jsonb)) loop
    v_url := btrim(coalesce(img->>'url', '')); v_path := btrim(coalesce(img->>'storage_path', ''));
    if v_url !~ '^https://' or char_length(v_url) > 600 then raise exception 'آدرس عکس نامعتبر است' using errcode = '22023'; end if;
    if v_path not like 'sellers/' || sid::text || '/%' or v_path like '%..%' or char_length(v_path) > 300 then
      raise exception 'مسیر عکس باید داخل پوشه‌ی همین فروشنده باشد' using errcode = '42501';
    end if;
    new_paths := new_paths || v_path; new_urls := new_urls || v_url;
  end loop;

  -- validate every variant BEFORE the first write
  for var in select * from jsonb_array_elements(p_product->'variants') loop
    v_sz := btrim(coalesce(var->>'size', '')); v_col := btrim(coalesce(var->>'color', ''));
    if v_sz = '' or char_length(v_sz) > 20 then raise exception 'سایز واریانت نامعتبر است' using errcode = '22023'; end if;
    if v_col = '' or char_length(v_col) > 30 then raise exception 'رنگ واریانت نامعتبر است' using errcode = '22023'; end if;
    begin v_price := (var->>'price_irr')::bigint; exception when others then v_price := null; end;
    if v_price is null or v_price < 10 or v_price > 9007199254740990 or v_price % 10 <> 0 then raise exception 'قیمت واریانت % / % نامعتبر است', v_sz, v_col using errcode = '22023'; end if;
    begin v_cmp := nullif(var->>'compare_at_price_irr', '')::bigint; exception when others then raise exception 'قیمت قبل از تخفیف نامعتبر است' using errcode = '22023'; end;
    if v_cmp is not null and (v_cmp < v_price or v_cmp > 9007199254740990 or v_cmp % 10 <> 0) then raise exception 'قیمت قبل از تخفیف باید ≥ قیمت فعلی باشد' using errcode = '22023'; end if;
    begin v_q := (var->>'quantity')::int; exception when others then v_q := null; end;
    if v_q is null or v_q < 0 or v_q > 1000000 then raise exception 'موجودی واریانت % / % نامعتبر است', v_sz, v_col using errcode = '22023'; end if;
    v_sku := nullif(btrim(coalesce(var->>'sku', '')), '');
    if v_sku is not null and (char_length(v_sku) > 40 or v_sku !~ '^[A-Za-z0-9._-]+$') then raise exception 'SKU نامعتبر است' using errcode = '22023'; end if;
    key := lower(v_sz) || '|' || lower(v_col);
    if key = any(seen) then raise exception 'واریانت تکراری: % / %', v_sz, v_col using errcode = '23505'; end if;
    seen := seen || key;
    if coalesce((var->>'is_active')::boolean, true) then n_active := n_active + 1; end if;
    -- is this variant a sensitive change (new, or price / compare / sku differs)?
    if not is_new then
      select * into ov from public.product_variants x where x.product_id = pid and x.size = v_sz and x.color = v_col;
      if not found or ov.price <> v_price or ov.compare_at_price is distinct from v_cmp or (v_sku is not null and v_sku <> ov.sku) then sensitive := true; end if;
    end if;
  end loop;

  if not is_new then
    select coalesce(array_agg(i.storage_path order by i.sort_order), '{}'), coalesce(array_agg(i.url order by i.sort_order), '{}')
      into old_paths, old_urls from public.product_images i where i.product_id = pid;
    if old_paths is distinct from new_paths or old_urls is distinct from new_urls then sensitive := true; end if;
    if (old.title, old.title_fa, old.description, old.description_fa, old.category_id, old.brand_id, old.tags)
       is distinct from (t_en, t_fa, nullif(d_en, ''), nullif(d_fa, ''), cid, bid, tags_arr) then sensitive := true; end if;
  end if;

  -- status: sellers can only ever land on draft / pending_review / (keep) active|rejected|inactive. Never "newly active".
  if is_new then st := (case when submit then 'pending_review' else 'draft' end)::public.product_status;
  else
    st := (case old.status
      when 'active' then case when sensitive then 'pending_review' else 'active' end
      when 'pending_review' then 'pending_review'
      when 'draft' then case when submit then 'pending_review' else 'draft' end
      when 'rejected' then case when submit then 'pending_review' else 'rejected' end
      when 'inactive' then case when submit then 'pending_review' else 'inactive' end
    end)::public.product_status;
  end if;
  if st = 'pending_review' then
    if cid is null then raise exception 'برای ارسال به بازبینی دسته را انتخاب کن' using errcode = '22023'; end if;
    if n_images < 1 then raise exception 'برای ارسال به بازبینی حداقل یک عکس لازم است' using errcode = '22023'; end if;
  end if;
  if st in ('pending_review', 'active') and n_active < 1 then raise exception 'حداقل یک واریانت فعال لازم است' using errcode = '22023'; end if;

  if is_new then
    insert into public.products (id, seller_id, category_id, brand_id, title, title_fa, description, description_fa, status, tags)
    values (pid, sid, cid, bid, t_en, t_fa, nullif(d_en, ''), nullif(d_fa, ''), st, tags_arr);
  else
    update public.products set category_id = cid, brand_id = bid, title = t_en, title_fa = t_fa,
      description = nullif(d_en, ''), description_fa = nullif(d_fa, ''), tags = tags_arr, status = st,
      review_note = case when st = 'pending_review' and old.status = 'rejected' then null else old.review_note end,
      updated_at = now()
    where id = pid;
  end if;

  -- images (replace the list)
  delete from public.product_images where product_id = pid;
  ix := 0;
  for img in select * from jsonb_array_elements(coalesce(p_product->'images', '[]'::jsonb)) loop
    insert into public.product_images (product_id, url, storage_path, sort_order) values (pid, btrim(img->>'url'), btrim(img->>'storage_path'), ix);
    ix := ix + 1;
  end loop;
  select coalesce(array_agg(p) filter (where p is not null and not (p = any (new_paths))), '{}') into removed from unnest(coalesce(old_paths, '{}')) p;

  -- variants + stock (upsert by size/colour; the rest is deactivated, never deleted)
  update public.product_variants set is_active = false where product_id = pid;
  for var in select * from jsonb_array_elements(p_product->'variants') loop
    v_sz := btrim(var->>'size'); v_col := btrim(var->>'color');
    v_price := (var->>'price_irr')::bigint; v_cmp := nullif(var->>'compare_at_price_irr', '')::bigint; v_q := (var->>'quantity')::int;
    v_sku := nullif(btrim(coalesce(var->>'sku', '')), '');
    select * into ov from public.product_variants x where x.product_id = pid and x.size = v_sz and x.color = v_col for update;
    if found then
      vid := ov.id;
      update public.product_variants set price = v_price, compare_at_price = v_cmp, sku = coalesce(v_sku, ov.sku),
        is_active = coalesce((var->>'is_active')::boolean, true) where id = vid;
    else
      insert into public.product_variants (product_id, sku, size, color, price, compare_at_price, is_active)
      values (pid, coalesce(v_sku, 'S' || substr(replace(sid::text, '-', ''), 1, 6) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
              v_sz, v_col, v_price, v_cmp, coalesce((var->>'is_active')::boolean, true))
      returning id into vid;
    end if;
    select * into inv from public.inventory i where i.variant_id = vid for update;
    if found then
      if v_q < inv.reserved then
        raise exception 'موجودی % / % نمی‌تواند کمتر از مقدار رزروشده (%) باشد', v_sz, v_col, inv.reserved using errcode = '22023';
      end if;
      update public.inventory set quantity = v_q, updated_at = now() where variant_id = vid;
    else
      insert into public.inventory (variant_id, quantity, reserved) values (vid, v_q, 0);
    end if;
  end loop;

  insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
  values (auth.uid(), case when is_new then 'seller.product.create' else 'seller.product.update' end, 'product', pid::text,
          jsonb_build_object('status', st, 'sensitive_change', sensitive));
  return jsonb_build_object('product_id', pid, 'created', is_new, 'status', st, 'removed_image_paths', to_jsonb(removed),
                            'needs_review', (st = 'pending_review'));
end $$;

-- ---------- deactivate ----------
create or replace function public.seller_set_product_inactive(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid := public._seller_ctx(); cur public.product_status;
begin
  select p.status into cur from public.products p where p.id = p_id and p.seller_id = sid for update;
  if cur is null then raise exception 'محصول پیدا نشد' using errcode = 'P0002'; end if;
  if cur <> 'inactive' then
    update public.products set status = 'inactive', updated_at = now() where id = p_id;
    insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
    values (auth.uid(), 'seller.product.deactivate', 'product', p_id::text, jsonb_build_object('from', cur));
  end if;
  return jsonb_build_object('product_id', p_id, 'status', 'inactive');
end $$;

-- ---------- reads ----------
create or replace function public.seller_list_products(p_search text default null, p_status text default null,
  p_sort text default 'updated_desc', p_limit int default 20, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid := public._seller_ctx(); lim int := least(greatest(coalesce(p_limit, 20), 1), 100); off int := greatest(coalesce(p_offset, 0), 0);
  pat text := null; st text := nullif(btrim(coalesce(p_status, '')), ''); res jsonb;
begin
  if st is not null and st not in ('draft', 'pending_review', 'active', 'inactive', 'rejected') then raise exception 'وضعیت نامعتبر' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_search, '')), '') is not null then
    pat := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  with base as (
    select p.id, p.title_fa, p.status::text as status, p.review_note, p.updated_at, c.name_fa as category_fa,
      (select i.url from public.product_images i where i.product_id = p.id order by i.sort_order limit 1) as image_url,
      (select min(v.price) from public.product_variants v where v.product_id = p.id and v.is_active) as min_price,
      (select coalesce(sum(greatest(0, n.quantity - n.reserved)), 0)::int from public.product_variants v join public.inventory n on n.variant_id = v.id
         where v.product_id = p.id and v.is_active) as stock
    from public.products p left join public.categories c on c.id = p.category_id
    where p.seller_id = sid and (st is null or p.status::text = st)
      and (pat is null or p.title_fa ilike pat or p.title ilike pat)
  ), ranked as (
    select b.*, row_number() over (order by
      case p_sort when 'updated_asc' then b.updated_at end asc,
      case p_sort when 'title' then b.title_fa end asc,
      case p_sort when 'price_asc' then b.min_price end asc nulls last,
      case p_sort when 'price_desc' then b.min_price end desc nulls last,
      case p_sort when 'stock_asc' then b.stock end asc,
      case p_sort when 'stock_desc' then b.stock end desc,
      b.updated_at desc, b.id) as rn
    from base b
  )
  select jsonb_build_object('total', (select count(*) from base),
    'rows', coalesce(jsonb_agg(to_jsonb(r) - 'rn' order by r.rn) filter (where r.rn > off and r.rn <= off + lim), '[]'::jsonb))
  into res from ranked r;
  return res;
end $$;

create or replace function public.seller_get_product(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare sid uuid := public._seller_ctx(); r jsonb;
begin
  select jsonb_build_object(
    'id', p.id, 'title_fa', p.title_fa, 'title', p.title, 'description_fa', p.description_fa, 'description', p.description,
    'status', p.status, 'review_note', p.review_note, 'tags', to_jsonb(p.tags), 'updated_at', p.updated_at,
    'category_slug', (select c.slug from public.categories c where c.id = p.category_id),
    'brand_slug', (select b.slug from public.brands b where b.id = p.brand_id),
    'images', coalesce((select jsonb_agg(jsonb_build_object('url', i.url, 'storage_path', i.storage_path) order by i.sort_order)
                         from public.product_images i where i.product_id = p.id), '[]'::jsonb),
    'variants', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'size', v.size, 'color', v.color, 'sku', v.sku,
                           'price_irr', v.price, 'compare_at_price_irr', v.compare_at_price, 'is_active', v.is_active,
                           'quantity', coalesce(n.quantity, 0), 'reserved', coalesce(n.reserved, 0)) order by v.size, v.color)
                         from public.product_variants v left join public.inventory n on n.variant_id = v.id where v.product_id = p.id), '[]'::jsonb))
  into r from public.products p where p.id = p_id and p.seller_id = sid;
  if r is null then raise exception 'محصول پیدا نشد' using errcode = 'P0002'; end if;
  return r;
end $$;

-- Paid seller orders only (unpaid orders merely hold a stock reservation). No customer personal data is returned.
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
    where so.seller_id = sid and o.status <> 'pending_payment' and (st is null or so.status::text = st)
  ), ranked as (select b.*, row_number() over (order by b.created_at desc, b.id) rn from base b)
  select jsonb_build_object('total', (select count(*) from base),
    'rows', coalesce(jsonb_agg(to_jsonb(r) - 'rn' order by r.rn) filter (where r.rn > off and r.rn <= off + lim), '[]'::jsonb))
  into res from ranked r;
  return res;
end $$;

-- Numbers come straight from stored rows. Gross = items_subtotal, commission/net = the values frozen on the seller order at
-- purchase time. Cancelled / refunded seller orders and fully refunded parents are excluded; partial refunds are not netted out
-- (the schema keeps no per-seller partial refund amount), so their count is returned for the UI to disclose.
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
      where so.seller_id = sid and o.status <> 'pending_payment' order by o.created_at desc limit 8) t), '[]'::jsonb));
  return res;
end $$;

-- ---------- admin review (reason is mandatory for a rejection) ----------
create or replace function public.admin_review_product(p_id uuid, p_approve boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur public.product_status; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public._admin_guard();
  select p.status into cur from public.products p where p.id = p_id for update;
  if cur is null then raise exception 'محصول پیدا نشد' using errcode = 'P0002'; end if;
  if cur <> 'pending_review' then raise exception 'فقط محصول در انتظار بازبینی قابل تأیید/رد است' using errcode = '22023'; end if;
  if p_approve then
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

-- ---------- grants ----------
revoke all on function public.seller_save_product(jsonb), public.seller_set_product_inactive(uuid),
  public.seller_list_products(text, text, text, int, int), public.seller_get_product(uuid),
  public.seller_list_orders(text, int, int), public.seller_dashboard_stats(int),
  public.admin_review_product(uuid, boolean, text) from public, anon;
grant execute on function public.seller_save_product(jsonb), public.seller_set_product_inactive(uuid),
  public.seller_list_products(text, text, text, int, int), public.seller_get_product(uuid),
  public.seller_list_orders(text, int, int), public.seller_dashboard_stats(int),
  public.admin_review_product(uuid, boolean, text) to authenticated;

-- ---------- Storage: sellers write only under sellers/<own seller id>/ (bucket created by 20261223) ----------
do $do$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema not found: seller storage policies were NOT created';
    return;
  end if;
  drop policy if exists product_images_seller_select on storage.objects;
  drop policy if exists product_images_seller_insert on storage.objects;
  drop policy if exists product_images_seller_update on storage.objects;
  drop policy if exists product_images_seller_delete on storage.objects;
  create policy product_images_seller_select on storage.objects for select to authenticated
    using (bucket_id = 'product-images' and name like 'sellers/' || public.my_approved_seller_id()::text || '/%');
  create policy product_images_seller_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'product-images' and name like 'sellers/' || public.my_approved_seller_id()::text || '/%' and name not like '%..%');
  create policy product_images_seller_update on storage.objects for update to authenticated
    using (bucket_id = 'product-images' and name like 'sellers/' || public.my_approved_seller_id()::text || '/%')
    with check (bucket_id = 'product-images' and name like 'sellers/' || public.my_approved_seller_id()::text || '/%' and name not like '%..%');
  create policy product_images_seller_delete on storage.objects for delete to authenticated
    using (bucket_id = 'product-images' and name like 'sellers/' || public.my_approved_seller_id()::text || '/%');
end $do$;

insert into public.app_migrations (name) values ('20261227_seller_system') on conflict do nothing;
