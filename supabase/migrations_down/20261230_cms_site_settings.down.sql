-- MANUAL ROLLBACK of 20261230_cms_site_settings.sql. Restores the foundation's cms_validate_content and drops the two new functions.
-- The published 'site-settings' page/revisions are DATA in the CMS tables and are NOT deleted (the public site simply stops being able to
-- publish new settings). To remove them too: delete from public.cms_pages where slug = 'site-settings' (revisions must be removed first: published
-- revisions are protected by a trigger and a restrict FK; export them before doing so).
begin;
drop function if exists public.cms_publish_site_settings(jsonb, int);
create or replace function public.cms_validate_content(p jsonb) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
declare s jsonb; ids text[] := '{}'; sid text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'content must be a JSON object' using errcode = '22023'; end if;
  if octet_length(p::text) > 262144 then raise exception 'content is larger than 256 KB' using errcode = '22023'; end if;
  if jsonb_typeof(p->'sections') <> 'array' then raise exception 'content.sections must be an array' using errcode = '22023'; end if;
  if jsonb_array_length(p->'sections') > 60 then raise exception 'at most 60 sections per page' using errcode = '22023'; end if;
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
drop function if exists public.cms_validate_site_settings(jsonb);
delete from public.app_migrations where name = '20261230_cms_site_settings';
commit;
