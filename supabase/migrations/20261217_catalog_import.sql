-- Phase 8: repeatable import of the SAMPLE catalog into real marketplace tables (products / variants / inventory).
-- Additive only. Requires schema.sql, rls.sql and commerce.sql to be applied first. Safe to re-run.
--
-- Prerequisite (never created here): an EXISTING, APPROVED seller (public.sellers.status = 'approved') owned by a real user.
-- The import never creates sellers, users or owners; it refuses to run without one.
-- Sample rows are marked by external_ref = 'sample:<id>' (and the tag 'sample') so they stay separable from real store data.

alter table public.products add column if not exists external_ref text;
create unique index if not exists products_seller_external_ref_key
  on public.products (seller_id, external_ref) where external_ref is not null;

-- Idempotent: products are matched on (seller_id, external_ref), variants on sku (globally unique), inventory on variant_id.
-- Re-running updates titles/prices/images but NEVER resets stock: inventory rows are only inserted when missing.
-- Payload prices are IRR (rial) integers, exactly what the database stores.
create or replace function public.import_sample_catalog(
  p_seller_id uuid,
  p_payload jsonb,
  p_status public.product_status default 'draft'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  prod jsonb; cat jsonb; var jsonb; img jsonb;
  pid uuid; vid uuid; cid uuid;
  n_prod int := 0; n_var int := 0; n_inv int := 0; q int; price bigint; ref text; sku_owner uuid; ix int;
begin
  -- operators only: the SQL editor / service role (not an API caller), or an admin account
  if public.is_api_caller() and not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('draft', 'active', 'inactive') then
    raise exception 'status must be draft, active or inactive' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sellers s where s.id = p_seller_id and s.status = 'approved') then
    raise exception 'seller % does not exist or is not approved; create/approve a real seller first (no seller is created by the import)', p_seller_id
      using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload->'products') <> 'array' then
    raise exception 'payload.products must be an array' using errcode = '22023';
  end if;

  for cat in select * from jsonb_array_elements(coalesce(p_payload->'categories', '[]'::jsonb)) loop
    insert into public.categories (slug, name_fa) values (cat->>'slug', cat->>'name_fa') on conflict (slug) do nothing;
  end loop;

  for prod in select * from jsonb_array_elements(p_payload->'products') loop
    ref := prod->>'external_ref';
    if ref is null or ref !~ '^sample:.+' then
      raise exception 'every imported product needs external_ref starting with "sample:"' using errcode = '22023';
    end if;
    select id into cid from public.categories where slug = prod->>'category_slug';

    insert into public.products (seller_id, category_id, title, title_fa, description, description_fa, status, tags, external_ref)
    values (p_seller_id, cid, prod->>'title', prod->>'title_fa', prod->>'description', prod->>'description_fa', p_status,
            coalesce(array(select jsonb_array_elements_text(prod->'tags')), '{}'), ref)
    on conflict (seller_id, external_ref) where external_ref is not null do update
      set category_id = excluded.category_id, title = excluded.title, title_fa = excluded.title_fa,
          description = excluded.description, description_fa = excluded.description_fa,
          status = excluded.status, tags = excluded.tags, updated_at = now()
    returning id into pid;
    n_prod := n_prod + 1;

    delete from public.product_images where product_id = pid;
    ix := 0;
    for img in select * from jsonb_array_elements(coalesce(prod->'images', '[]'::jsonb)) loop
      insert into public.product_images (product_id, url, sort_order) values (pid, img #>> '{}', ix);
      ix := ix + 1;
    end loop;

    for var in select * from jsonb_array_elements(prod->'variants') loop
      price := (var->>'price_irr')::bigint;
      q := (var->>'quantity')::int;
      if price is null or price < 0 or price > 9007199254740991 then raise exception 'invalid price_irr for sku %', var->>'sku' using errcode = '22023'; end if;
      if q is null or q < 0 then raise exception 'invalid quantity for sku %', var->>'sku' using errcode = '22023'; end if;
      if (var->>'sku') !~ '^SMP-' then raise exception 'sample sku must start with SMP-: %', var->>'sku' using errcode = '22023'; end if;

      select v.product_id into sku_owner from public.product_variants v where v.sku = var->>'sku';
      if sku_owner is not null and sku_owner <> pid then
        raise exception 'sku % already belongs to another product', var->>'sku' using errcode = '23505';
      end if;

      insert into public.product_variants (product_id, sku, size, color, price, is_active)
      values (pid, var->>'sku', var->>'size', var->>'color', price, true)
      on conflict (sku) do update set price = excluded.price, size = excluded.size, color = excluded.color, is_active = true
      returning id into vid;
      n_var := n_var + 1;

      insert into public.inventory (variant_id, quantity, reserved) values (vid, q, 0) on conflict (variant_id) do nothing;
      if found then n_inv := n_inv + 1; end if;
    end loop;
  end loop;

  return jsonb_build_object('products', n_prod, 'variants', n_var, 'inventory_created', n_inv, 'status', p_status);
end;
$$;

-- Separation helper: switch ALL sample products of a seller (e.g. hide them when real products go live).
create or replace function public.set_sample_catalog_status(p_seller_id uuid, p_status public.product_status)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if public.is_api_caller() and not public.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('draft', 'active', 'inactive') then raise exception 'status must be draft, active or inactive' using errcode = '22023'; end if;
  update public.products set status = p_status, updated_at = now()
  where seller_id = p_seller_id and external_ref like 'sample:%';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Operators only (SQL editor / service role). Not callable by anon/authenticated API roles at all.
revoke all on function public.import_sample_catalog(uuid, jsonb, public.product_status) from public, anon, authenticated;
revoke all on function public.set_sample_catalog_status(uuid, public.product_status) from public, anon, authenticated;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261217_catalog_import') on conflict do nothing;
