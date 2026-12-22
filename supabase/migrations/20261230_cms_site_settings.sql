-- Shared site settings (home-page texts, footer, CONTACT DETAILS, theme) stored in the EXISTING CMS tables (cms_pages / cms_page_revisions).
-- No new table: the settings live in the published revision of the page with slug 'site-settings', under content.settings.
-- Additive and re-runnable. Requires 20261229_cms_foundation.sql.
--  * cms_validate_site_settings   server-side whitelist/format validation (client validation is only a convenience).
--  * cms_validate_content         (replaced) additionally validates content.settings when present.
--  * cms_publish_site_settings    ADMIN-only, atomic create-or-publish with optimistic concurrency; every publish is an immutable revision
--                                 (history + rollback via the existing cms_restore_revision). Nothing is public until this succeeds.
-- Public read stays cms_get_published('site-settings') (published revision only; drafts are unreachable).
-- Keep the key list in sync with src/lib/shared-site-content.ts (a test enforces it).

create or replace function public.cms_validate_site_settings(p jsonb) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  k text; v jsonb; el jsonb; ek text; ev jsonb; s text; n int;
  str_keys text[] := array['brandName','brandNameFa','heroEyebrow','heroTitleLine1','heroTitleHighlight','heroTitleLine2','heroLead','heroImage',
    'ctaPrimaryLabel','ctaPrimaryHref','ctaSecondaryLabel','ctaSecondaryHref','featuredTitle','featuredSubtitle','stepsTitle','stepsSubtitle',
    'categoriesTitle','categoriesSubtitle','popularTitle','popularSubtitle','aboutEyebrow','aboutTitle','aboutBody','aboutImage','aboutCtaLabel',
    'aboutCtaHref','footerBlurb','footerTagline','telegramUrl','telegramLabel','contactEmail','contactPhone',
    'colorBackground','colorForeground','colorAccent','colorPrimary','bodyFontId','displayFontId'];
  link_re constant text := '^(/[^[:space:]/][^[:space:]]*|/|https://[^[:space:]]+)$';
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'settings must be a JSON object' using errcode = '22023'; end if;
  if octet_length(p::text) > 65536 then raise exception 'settings are larger than 64 KB' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p) loop
    if k = 'steps' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 12 then raise exception 'steps must be an array of at most 12 items' using errcode = '22023'; end if;
      for el in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(el) <> 'object' then raise exception 'every step must be an object' using errcode = '22023'; end if;
        for ek, ev in select * from jsonb_each(el) loop
          if ek not in ('num','title','desc') or jsonb_typeof(ev) <> 'string' or length(ev #>> '{}') > 600 or (ev #>> '{}') ~* '<\s*/?\s*[a-z!]' then
            raise exception 'invalid step field %', ek using errcode = '22023';
          end if;
        end loop;
      end loop;
    elsif k = 'categories' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 24 then raise exception 'categories must be an array of at most 24 items' using errcode = '22023'; end if;
      for el in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(el) <> 'object' then raise exception 'every category must be an object' using errcode = '22023'; end if;
        for ek, ev in select * from jsonb_each(el) loop
          if ek not in ('id','title','desc','image','href') or jsonb_typeof(ev) <> 'string' or length(ev #>> '{}') > 600 or (ev #>> '{}') ~* '<\s*/?\s*[a-z!]' then
            raise exception 'invalid category field %', ek using errcode = '22023';
          end if;
          s := ev #>> '{}';
          if ek = 'id' and s !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'invalid category id' using errcode = '22023'; end if;
          if ek in ('image','href') and s <> '' and s !~ link_re then raise exception 'category % must be an https URL or a site path', ek using errcode = '22023'; end if;
        end loop;
      end loop;
    elsif k = any (str_keys) then
      if jsonb_typeof(v) <> 'string' then raise exception 'setting % must be a string', k using errcode = '22023'; end if;
      s := v #>> '{}';
      if length(s) > 2000 then raise exception 'setting % is too long', k using errcode = '22023'; end if;
      if s ~* '<\s*/?\s*[a-z!]' then raise exception 'setting % must not contain markup', k using errcode = '22023'; end if;
      if k in ('ctaPrimaryHref','ctaSecondaryHref','aboutCtaHref','heroImage','aboutImage') and s <> '' and s !~ link_re then
        raise exception 'setting % must be an https URL or a site path (no javascript:, data: or //)', k using errcode = '22023';
      end if;
      if k = 'telegramUrl' and s <> '' and s !~* '^https://(t\.me|telegram\.me|telegram\.dog)/[^[:space:]]*$' then
        raise exception 'telegramUrl must be an https Telegram link' using errcode = '22023';
      end if;
      if k = 'contactEmail' and s <> '' and (length(s) > 254 or s !~ '^[^[:space:]@<>"'']+@[^[:space:]@<>"'']+\.[^[:space:]@<>"'']{2,}$') then
        raise exception 'contactEmail is not a valid e-mail address' using errcode = '22023';
      end if;
      if k = 'contactPhone' and s <> '' then
        n := length(regexp_replace(s, '\D', '', 'g'));
        if s !~ '^\+?[0-9[:space:]().-]{7,24}$' or n < 7 or n > 15 then raise exception 'contactPhone is not a valid phone number' using errcode = '22023'; end if;
      end if;
      if k like 'color%' and s <> '' and s !~ '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' then raise exception 'setting % must be a hex colour like #172B2A', k using errcode = '22023'; end if;
      if k in ('bodyFontId','displayFontId') and s !~ '^[a-z0-9-]{0,40}$' then raise exception 'invalid font id' using errcode = '22023'; end if;
    else
      raise exception 'unknown setting %', k using errcode = '22023';
    end if;
  end loop;
end $$;

-- cms_validate_content: identical to the foundation version plus the settings check.
create or replace function public.cms_validate_content(p jsonb) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
declare s jsonb; ids text[] := '{}'; sid text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'content must be a JSON object' using errcode = '22023'; end if;
  if octet_length(p::text) > 262144 then raise exception 'content is larger than 256 KB' using errcode = '22023'; end if;
  if jsonb_typeof(p->'sections') <> 'array' then raise exception 'content.sections must be an array' using errcode = '22023'; end if;
  if jsonb_array_length(p->'sections') > 60 then raise exception 'at most 60 sections per page' using errcode = '22023'; end if;
  if p ? 'settings' then perform public.cms_validate_site_settings(p->'settings'); end if;
  for s in select * from jsonb_array_elements(p->'sections') loop
    if jsonb_typeof(s) <> 'object' then raise exception 'every section must be an object' using errcode = '22023'; end if;
    sid := s->>'id';
    if sid is null or sid !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'invalid section id' using errcode = '22023'; end if;
    if sid = any (ids) then raise exception 'duplicate section id %', sid using errcode = '22023'; end if;
    ids := ids || sid;
    if (s->>'type') is null or not ((s->>'type') = any (public.cms_allowed_section_types())) then
      raise exception 'section type % is not allowed', coalesce(s->>'type', '(null)') using errcode = '22023';
    end if;
    if s ? 'enabled' and jsonb_typeof(s->'enabled') <> 'boolean' then raise exception 'section.enabled must be boolean' using errcode = '22023'; end if;
    if jsonb_typeof(coalesce(s->'props', '{}'::jsonb)) <> 'object' then raise exception 'section.props must be an object' using errcode = '22023'; end if;
  end loop;
end $$;

-- Atomic admin publish of the shared site settings. p_expected_revision = the published revision number the editor loaded (0 = none yet).
create or replace function public.cms_publish_site_settings(p_settings jsonb, p_expected_revision int default 0)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pg public.cms_pages; cur int := 0; nextno int; rid uuid;
begin
  perform public.cms_validate_site_settings(p_settings);
  insert into public.cms_pages (slug, title, created_by) values ('site-settings', 'Site settings', uid) on conflict (slug) do nothing;
  select * into pg from public.cms_pages where slug = 'site-settings' for update;
  if pg.status = 'archived' then raise exception 'the site-settings page is archived' using errcode = '22023'; end if;
  if pg.published_revision_id is not null then
    select revision_number into cur from public.cms_page_revisions where id = pg.published_revision_id;
  end if;
  if p_expected_revision is distinct from cur then
    raise exception 'edit conflict: the published settings changed (expected %, current %)', p_expected_revision, cur using errcode = '40001';
  end if;
  select coalesce(max(revision_number), 0) + 1 into nextno from public.cms_page_revisions where page_id = pg.id;
  if pg.published_revision_id is not null then
    update public.cms_page_revisions set status = 'superseded' where id = pg.published_revision_id;
  end if;
  insert into public.cms_page_revisions (page_id, revision_number, content, status, created_by, schema_version, published_at, note)
    values (pg.id, nextno, jsonb_build_object('schemaVersion', 1, 'sections', '[]'::jsonb, 'settings', p_settings), 'published', uid, 1, now(), 'site settings')
    returning id into rid;
  update public.cms_pages set published_revision_id = rid, status = 'published', updated_at = now() where id = pg.id;
  insert into public.cms_audit_log (actor, action, page_id, revision_id, detail)
    values (uid, 'settings.publish', pg.id, rid, jsonb_build_object('revision_number', nextno));
  return jsonb_build_object('revision_id', rid, 'revision_number', nextno);
end $$;

revoke all on function public.cms_validate_site_settings(jsonb) from public;
grant execute on function public.cms_validate_site_settings(jsonb) to anon, authenticated;
revoke all on function public.cms_validate_content(jsonb) from public;
grant execute on function public.cms_validate_content(jsonb) to anon, authenticated;
revoke all on function public.cms_publish_site_settings(jsonb, int) from public, anon;
grant execute on function public.cms_publish_site_settings(jsonb, int) to authenticated;

insert into public.app_migrations (name) values ('20261230_cms_site_settings') on conflict do nothing;
