-- SETCHI targeted production reconciliation: admin product RPC + least-privilege stock view.
-- Apply after the existing 20261223_admin_products migration. This does not touch unrelated schema.

create or replace function public.admin_save_product(p_product jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pid uuid; sid uuid; cid uuid; st public.product_status; seller_st public.seller_status; old_seller uuid;
  t_fa text; t_en text; d_fa text; d_en text; tags_arr text[]; is_new boolean;
  img jsonb; var jsonb; vid uuid; ix int := 0;
  nvars int; n_active int := 0; v_price bigint; v_cmp bigint; v_q int; v_sz text; v_col text;
  old_paths text[]; new_paths text[] := '{}'; removed text[]; kept uuid[] := '{}'; n_deact int := 0;
  seen text[] := '{}'; key text; r record; v_status text; v_slug text; v_path text; v_url text;
begin
  perform public._admin_guard();
  if p_product is null or jsonb_typeof(p_product) <> 'object' then
    raise exception 'product payload must be an object' using errcode = '22023';
  end if;

  pid := coalesce(nullif(p_product->>'id', '')::uuid, gen_random_uuid());
  t_fa := btrim(coalesce(p_product->>'title_fa', ''));
  t_en := coalesce(nullif(btrim(coalesce(p_product->>'title', '')), ''), t_fa);
  d_fa := btrim(coalesce(p_product->>'description_fa', ''));
  d_en := btrim(coalesce(p_product->>'description', ''));
  if char_length(t_fa) < 2 or char_length(t_fa) > 120 then raise exception 'نام فارسی باید ۲ تا ۱۲۰ نویسه باشد' using errcode = '22023'; end if;
  if char_length(t_en) > 120 then raise exception 'نام انگلیسی بیش از ۱۲۰ نویسه است' using errcode = '22023'; end if;
  if char_length(d_fa) > 2000 or char_length(d_en) > 2000 then raise exception 'توضیحات بیش از ۲۰۰۰ نویسه است' using errcode = '22023'; end if;

  v_status := coalesce(p_product->>'status', 'draft');
  if v_status not in ('draft', 'pending_review', 'active', 'inactive', 'rejected') then
    raise exception 'وضعیت نامعتبر: %', v_status using errcode = '22023';
  end if;
  st := v_status::public.product_status;

  begin sid := (p_product->>'seller_id')::uuid; exception when others then sid := null; end;
  select s.status into seller_st from public.sellers s where s.id = sid;
  if seller_st is null then raise exception 'فروشنده پیدا نشد' using errcode = '22023'; end if;
  if st = 'active' and seller_st <> 'approved' then
    raise exception 'محصول فروشنده‌ی تأییدنشده نمی‌تواند فعال شود' using errcode = '22023';
  end if;

  v_slug := nullif(btrim(coalesce(p_product->>'category_slug', '')), '');
  if v_slug is not null then
    select c.id into cid from public.categories c where c.slug = v_slug;
    if cid is null then raise exception 'دسته پیدا نشد: %', v_slug using errcode = '22023'; end if;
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
  if coalesce(jsonb_typeof(p_product->'images'), 'array') <> 'array' or jsonb_array_length(coalesce(p_product->'images', '[]'::jsonb)) > 8 then
    raise exception 'حداکثر ۸ عکس مجاز است' using errcode = '22023';
  end if;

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
    key := lower(v_sz) || '|' || lower(v_col);
    if key = any(seen) then raise exception 'واریانت تکراری: % / %', v_sz, v_col using errcode = '23505'; end if;
    seen := seen || key;
    if coalesce((var->>'is_active')::boolean, true) then n_active := n_active + 1; end if;
  end loop;
  if st = 'active' and n_active < 1 then raise exception 'محصول فعال باید حداقل یک واریانت فعال داشته باشد' using errcode = '22023'; end if;

  for img in select * from jsonb_array_elements(coalesce(p_product->'images', '[]'::jsonb)) loop
    v_url := img->>'url'; v_path := nullif(img->>'storage_path', '');
    if v_url is null or char_length(v_url) > 2048 or v_url !~ '^(https://|/)[^[:space:]]+$' then raise exception 'نشانی عکس نامعتبر است' using errcode = '22023'; end if;
    -- an uploaded object must live under THIS product's folder: a product can never reference another product's file
    if v_path is not null then
      if v_path !~ ('^products/' || pid::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'مسیر فایل عکس نامعتبر است' using errcode = '22023'; end if;
      new_paths := new_paths || v_path;
    end if;
  end loop;

  select p.seller_id into old_seller from public.products p where p.id = pid for update;
  is_new := old_seller is null;
  if not is_new and old_seller <> sid then raise exception 'فروشنده‌ی محصول قابل تغییر نیست' using errcode = '22023'; end if;

  insert into public.products (id, seller_id, category_id, title, title_fa, description, description_fa, status, tags)
  values (pid, sid, cid, t_en, t_fa, nullif(d_en, ''), nullif(d_fa, ''), st, tags_arr)
  on conflict (id) do update
    set category_id = excluded.category_id, title = excluded.title, title_fa = excluded.title_fa,
        description = excluded.description, description_fa = excluded.description_fa,
        status = excluded.status, tags = excluded.tags, updated_at = now();

  -- images: replace the set; paths that disappeared are returned so the client can delete the Storage objects AFTER commit
  select coalesce(array_agg(i.storage_path) filter (where i.storage_path is not null), '{}') into old_paths from public.product_images i where i.product_id = pid;
  select coalesce(array_agg(x), '{}') into removed from unnest(old_paths) x where x <> all (new_paths);
  delete from public.product_images where product_id = pid;
  ix := 0;
  for img in select * from jsonb_array_elements(coalesce(p_product->'images', '[]'::jsonb)) loop
    insert into public.product_images (product_id, url, storage_path, sort_order) values (pid, img->>'url', nullif(img->>'storage_path', ''), ix);
    ix := ix + 1;
  end loop;

  -- variants + inventory
  for var in select * from jsonb_array_elements(p_product->'variants') loop
    v_sz := btrim(var->>'size'); v_col := btrim(var->>'color');
    v_price := (var->>'price_irr')::bigint; v_cmp := nullif(var->>'compare_at_price_irr', '')::bigint; v_q := (var->>'quantity')::int;
    vid := nullif(var->>'id', '')::uuid;
    if vid is null then
      -- no id: an existing variant of THIS product with the same size/colour is updated (a repeated submit never duplicates)
      select v.id into vid from public.product_variants v where v.product_id = pid and lower(v.size) = lower(v_sz) and lower(v.color) = lower(v_col);
    end if;
    if vid is not null then
      if not exists (select 1 from public.product_variants v where v.id = vid and v.product_id = pid) then
        raise exception 'واریانت به این محصول تعلق ندارد' using errcode = '22023';
      end if;
      update public.product_variants set size = v_sz, color = v_col, price = v_price, compare_at_price = v_cmp,
        is_active = coalesce((var->>'is_active')::boolean, true) where id = vid;
    else
      vid := gen_random_uuid();
      insert into public.product_variants (id, product_id, sku, size, color, price, compare_at_price, is_active)
      values (vid, pid, 'ADM-' || upper(substr(replace(vid::text, '-', ''), 1, 12)), v_sz, v_col, v_price, v_cmp, coalesce((var->>'is_active')::boolean, true));
    end if;
    kept := kept || vid;
    if exists (select 1 from public.inventory i where i.variant_id = vid and i.reserved > v_q) then
      raise exception 'موجودی واریانت % / % کمتر از مقدار رزروشده است', v_sz, v_col using errcode = '23514';
    end if;
    insert into public.inventory (variant_id, quantity) values (vid, v_q)
    on conflict (variant_id) do update set quantity = excluded.quantity, updated_at = now();
  end loop;

  -- variants removed from the form: deleted when nothing references them; kept hidden (is_active=false) when an order refers to
  -- them, so order history and pending reservations stay valid (a reservation only exists for an ordered variant)
  for r in select v.id from public.product_variants v where v.product_id = pid and v.id <> all (kept) loop
    if exists (select 1 from public.order_items oi where oi.variant_id = r.id) then
      update public.product_variants set is_active = false where id = r.id; n_deact := n_deact + 1;
    else
      delete from public.cart_items where variant_id = r.id;
      delete from public.product_variants where id = r.id;
    end if;
  end loop;

  insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
  values (auth.uid(), case when is_new then 'product.create' else 'product.update' end, 'product', pid::text, jsonb_build_object('status', st, 'variants', nvars));

  return jsonb_build_object('product_id', pid, 'created', is_new, 'status', st, 'removed_image_paths', to_jsonb(removed), 'deactivated_variants', n_deact);
exception when unique_violation then
  raise exception 'SKU یا ترکیب سایز/رنگ تکراری است' using errcode = '23505';
end $$;

-- Remove the SECURITY DEFINER view. The invoker view now respects the caller's RLS policies.
-- Only the minimum stock columns and seller listing columns are readable by storefront roles.

 drop policy if exists inventory_public_storefront_read on public.inventory;
create policy inventory_public_storefront_read
on public.inventory for select to anon, authenticated
using (exists (
  select 1
  from public.product_variants v
  join public.products p on p.id = v.product_id
  join public.sellers s on s.id = p.seller_id
  where v.id = inventory.variant_id
    and v.is_active
    and p.status = 'active'
    and s.status = 'approved'
));

-- RLS still limits sellers to approved public rows; only id/status are exposed.
grant select (id, status) on public.sellers to anon, authenticated;
grant select (variant_id, quantity, reserved) on public.inventory to anon, authenticated;

create or replace view public.storefront_stock
with (security_invoker = true) as
select i.variant_id,
       v.product_id,
       greatest(0, i.quantity - i.reserved) as available
from public.inventory i
join public.product_variants v on v.id = i.variant_id
join public.products p on p.id = v.product_id
join public.sellers s on s.id = p.seller_id
where v.is_active
  and p.status = 'active'
  and s.status = 'approved';

revoke all on public.storefront_stock from public;
grant select on public.storefront_stock to anon, authenticated;

-- Keep admin writes unavailable to anonymous callers.
revoke all on function public.admin_save_product(jsonb) from public, anon;
grant execute on function public.admin_save_product(jsonb) to authenticated;

