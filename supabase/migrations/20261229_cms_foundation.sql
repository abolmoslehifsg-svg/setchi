-- CMS foundation (page builder): pages, immutable-once-published revisions, audit log, admin-only RPCs, public read of PUBLISHED content only.
-- Additive and re-runnable. Does not touch existing tables. Requires rls.sql (is_admin, is_not_banned) and app_migrations.
-- Design: content is validated JSON (no HTML/JS). The database checks STRUCTURE (size, unique ids, section-type allowlist);
-- the typed schema in src/lib/page-builder validates every PROP and runs again in the renderer (invalid => safe fallback).
-- Keep `cms_allowed_section_types()` in sync with src/lib/page-builder/registry-defs.ts (a test enforces this).

create table if not exists public.cms_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title text not null check (length(btrim(title)) between 1 and 200),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_revision_id uuid,
  draft_revision_id uuid,
  seo_title text check (seo_title is null or length(seo_title) <= 120),
  seo_description text check (seo_description is null or length(seo_description) <= 300),
  og_image text check (og_image is null or (length(og_image) <= 2048 and og_image ~ '^(https://|/)[^[:space:]]+$')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cms_page_revisions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.cms_pages(id) on delete cascade,
  revision_number int not null check (revision_number > 0),
  version int not null default 1,                       -- bumped on every draft save (optimistic concurrency)
  schema_version int not null default 1 check (schema_version > 0),
  content jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'superseded')),
  note text check (note is null or length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (page_id, revision_number)
);
create index if not exists cms_page_revisions_page_idx on public.cms_page_revisions (page_id, revision_number desc);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cms_pages_published_revision_fk') then
    alter table public.cms_pages add constraint cms_pages_published_revision_fk
      foreign key (published_revision_id) references public.cms_page_revisions(id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cms_pages_draft_revision_fk') then
    alter table public.cms_pages add constraint cms_pages_draft_revision_fk
      foreign key (draft_revision_id) references public.cms_page_revisions(id) on delete set null;
  end if;
end $$;

create table if not exists public.cms_audit_log (
  id bigserial primary key,
  actor uuid,
  action text not null,
  page_id uuid,
  revision_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- validation ----------
create or replace function public.cms_allowed_section_types() returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array['hero','rich-text','image-text','steps','category-grid','cta-banner']
$$;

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

-- ---------- authorization ----------
create or replace function public._cms_guard() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_admin() or not public.is_not_banned() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- ---------- revisions are immutable once published ----------
create or replace function public.cms_revisions_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'published revisions cannot be deleted' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'draft' and (new.content is distinct from old.content or new.schema_version is distinct from old.schema_version
        or new.revision_number is distinct from old.revision_number or new.page_id is distinct from old.page_id) then
      raise exception 'published revisions are immutable' using errcode = '42501';
    end if;
    if new.status is distinct from old.status
       and not ((old.status = 'draft' and new.status = 'published') or (old.status = 'published' and new.status = 'superseded')) then
      raise exception 'illegal revision status change % -> %', old.status, new.status using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cms_revisions_guard_trg on public.cms_page_revisions;
create trigger cms_revisions_guard_trg before update or delete on public.cms_page_revisions
  for each row execute function public.cms_revisions_guard();

-- ---------- RPCs (all admin-only, in-body guard) ----------
create or replace function public.cms_create_page(p_slug text, p_title text, p_content jsonb default '{"schemaVersion":1,"sections":[]}'::jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pid uuid; rid uuid;
begin
  perform public.cms_validate_content(p_content);
  insert into public.cms_pages (slug, title, created_by) values (p_slug, p_title, uid) returning id into pid;
  insert into public.cms_page_revisions (page_id, revision_number, content, created_by, schema_version)
    values (pid, 1, p_content, uid, coalesce((p_content->>'schemaVersion')::int, 1)) returning id into rid;
  update public.cms_pages set draft_revision_id = rid where id = pid;
  insert into public.cms_audit_log (actor, action, page_id, revision_id, detail) values (uid, 'page.create', pid, rid, jsonb_build_object('slug', p_slug));
  return pid;
end $$;

-- Autosave target. Updates the page's working draft in place (no revision spam); starts a new draft revision if none exists.
-- p_expected_version: the `version` the editor last saw; a different value means someone else saved => conflict (40001), nothing is overwritten.
create or replace function public.cms_save_draft(p_page_id uuid, p_content jsonb, p_expected_version int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pg public.cms_pages; rv public.cms_page_revisions; nextno int; src jsonb;
begin
  perform public.cms_validate_content(p_content);
  select * into pg from public.cms_pages where id = p_page_id for update;
  if not found then raise exception 'page not found' using errcode = 'P0002'; end if;
  if pg.status = 'archived' then raise exception 'archived pages cannot be edited' using errcode = '22023'; end if;
  if pg.draft_revision_id is null then
    -- no working draft: it must be created from the published revision, version starts at 1
    if p_expected_version is distinct from 0 then raise exception 'edit conflict: the draft changed (expected %, there is no draft)', p_expected_version using errcode = '40001'; end if;
    select coalesce(max(revision_number), 0) + 1 into nextno from public.cms_page_revisions where page_id = p_page_id;
    insert into public.cms_page_revisions (page_id, revision_number, content, created_by, schema_version)
      values (p_page_id, nextno, p_content, uid, coalesce((p_content->>'schemaVersion')::int, 1)) returning * into rv;
    update public.cms_pages set draft_revision_id = rv.id, updated_at = now() where id = p_page_id;
  else
    select * into rv from public.cms_page_revisions where id = pg.draft_revision_id for update;
    if rv.version is distinct from p_expected_version then
      raise exception 'edit conflict: the draft changed (expected %, current %)', p_expected_version, rv.version using errcode = '40001';
    end if;
    update public.cms_page_revisions set content = p_content, version = version + 1, updated_at = now(),
      schema_version = coalesce((p_content->>'schemaVersion')::int, 1) where id = rv.id returning * into rv;
    update public.cms_pages set updated_at = now() where id = p_page_id;
  end if;
  insert into public.cms_audit_log (actor, action, page_id, revision_id, detail) values (uid, 'draft.save', p_page_id, rv.id, jsonb_build_object('version', rv.version));
  return jsonb_build_object('revision_id', rv.id, 'revision_number', rv.revision_number, 'version', rv.version);
end $$;

-- Atomic: one transaction (a failure rolls everything back, the live page is never half-updated).
create or replace function public.cms_publish(p_page_id uuid, p_expected_version int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pg public.cms_pages; rv public.cms_page_revisions;
begin
  select * into pg from public.cms_pages where id = p_page_id for update;
  if not found then raise exception 'page not found' using errcode = 'P0002'; end if;
  if pg.status = 'archived' then raise exception 'archived pages cannot be published' using errcode = '22023'; end if;
  if pg.draft_revision_id is null then raise exception 'there is no draft to publish' using errcode = '22023'; end if;
  select * into rv from public.cms_page_revisions where id = pg.draft_revision_id for update;
  if rv.version is distinct from p_expected_version then
    raise exception 'edit conflict: the draft changed (expected %, current %)', p_expected_version, rv.version using errcode = '40001';
  end if;
  perform public.cms_validate_content(rv.content);   -- re-validate what is about to go live
  if pg.published_revision_id is not null then
    update public.cms_page_revisions set status = 'superseded' where id = pg.published_revision_id;
  end if;
  update public.cms_page_revisions set status = 'published', published_at = now() where id = rv.id;
  update public.cms_pages set published_revision_id = rv.id, draft_revision_id = null, status = 'published', updated_at = now() where id = p_page_id;
  insert into public.cms_audit_log (actor, action, page_id, revision_id, detail) values (uid, 'page.publish', p_page_id, rv.id, jsonb_build_object('revision_number', rv.revision_number));
  return jsonb_build_object('revision_id', rv.id, 'revision_number', rv.revision_number);
end $$;

-- Restore = copy an older revision into a NEW draft (never edits history). With p_publish the copy goes live in the same transaction (rollback).
create or replace function public.cms_restore_revision(p_page_id uuid, p_revision_id uuid, p_publish boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pg public.cms_pages; src public.cms_page_revisions; nextno int; nr public.cms_page_revisions;
begin
  select * into pg from public.cms_pages where id = p_page_id for update;
  if not found then raise exception 'page not found' using errcode = 'P0002'; end if;
  if pg.status = 'archived' then raise exception 'archived pages cannot be edited' using errcode = '22023'; end if;
  select * into src from public.cms_page_revisions where id = p_revision_id and page_id = p_page_id;
  if not found then raise exception 'revision not found for this page' using errcode = 'P0002'; end if;
  perform public.cms_validate_content(src.content);
  if pg.draft_revision_id is not null then delete from public.cms_page_revisions where id = pg.draft_revision_id and status = 'draft'; end if;
  select coalesce(max(revision_number), 0) + 1 into nextno from public.cms_page_revisions where page_id = p_page_id;
  insert into public.cms_page_revisions (page_id, revision_number, content, created_by, schema_version, note)
    values (p_page_id, nextno, src.content, uid, src.schema_version, 'restored from revision ' || src.revision_number) returning * into nr;
  update public.cms_pages set draft_revision_id = nr.id, updated_at = now() where id = p_page_id;
  insert into public.cms_audit_log (actor, action, page_id, revision_id, detail)
    values (uid, 'revision.restore', p_page_id, nr.id, jsonb_build_object('from_revision', src.revision_number, 'publish', p_publish));
  if p_publish then return public.cms_publish(p_page_id, nr.version); end if;
  return jsonb_build_object('revision_id', nr.id, 'revision_number', nr.revision_number, 'version', nr.version);
end $$;

create or replace function public.cms_update_page_meta(p_page_id uuid, p_title text, p_seo_title text, p_seo_description text, p_og_image text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard();
begin
  update public.cms_pages set title = p_title, seo_title = nullif(btrim(p_seo_title), ''), seo_description = nullif(btrim(p_seo_description), ''),
    og_image = nullif(btrim(p_og_image), ''), updated_at = now() where id = p_page_id;
  if not found then raise exception 'page not found' using errcode = 'P0002'; end if;
  insert into public.cms_audit_log (actor, action, page_id) values (uid, 'page.meta', p_page_id);
end $$;

create or replace function public.cms_archive_page(p_page_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := public._cms_guard(); pg public.cms_pages;
begin
  select * into pg from public.cms_pages where id = p_page_id for update;
  if not found then raise exception 'page not found' using errcode = 'P0002'; end if;
  update public.cms_pages set status = case when p_archived then 'archived' when published_revision_id is not null then 'published' else 'draft' end,
    updated_at = now() where id = p_page_id;
  insert into public.cms_audit_log (actor, action, page_id, detail) values (uid, 'page.archive', p_page_id, jsonb_build_object('archived', p_archived));
end $$;

-- Public read: ONLY the published revision of a published page. Drafts are unreachable through this function and through RLS.
create or replace function public.cms_get_published(p_slug text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('slug', p.slug, 'title', p.title, 'seo_title', p.seo_title, 'seo_description', p.seo_description,
    'og_image', p.og_image, 'revision_number', r.revision_number, 'schema_version', r.schema_version, 'published_at', r.published_at, 'content', r.content)
  from public.cms_pages p join public.cms_page_revisions r on r.id = p.published_revision_id
  where p.slug = p_slug and p.status = 'published' and r.status = 'published'
$$;

-- ---------- RLS ----------
alter table public.cms_pages enable row level security;
alter table public.cms_page_revisions enable row level security;
alter table public.cms_audit_log enable row level security;

drop policy if exists cms_pages_public_read on public.cms_pages;
create policy cms_pages_public_read on public.cms_pages for select using (status = 'published');
drop policy if exists cms_pages_admin_read on public.cms_pages;
create policy cms_pages_admin_read on public.cms_pages for select using (public.is_admin());
drop policy if exists cms_revisions_public_read on public.cms_page_revisions;
create policy cms_revisions_public_read on public.cms_page_revisions for select
  using (status = 'published' and exists (select 1 from public.cms_pages p where p.published_revision_id = cms_page_revisions.id and p.status = 'published'));
drop policy if exists cms_revisions_admin_read on public.cms_page_revisions;
create policy cms_revisions_admin_read on public.cms_page_revisions for select using (public.is_admin());
drop policy if exists cms_audit_admin_read on public.cms_audit_log;
create policy cms_audit_admin_read on public.cms_audit_log for select using (public.is_admin());

-- No API role can write tables directly: every change goes through the admin-guarded RPCs above.
revoke all on public.cms_pages, public.cms_page_revisions, public.cms_audit_log from anon, authenticated;
grant select on public.cms_pages, public.cms_page_revisions to anon, authenticated;
grant select on public.cms_audit_log to authenticated;
revoke all on sequence public.cms_audit_log_id_seq from anon, authenticated;

revoke all on function public._cms_guard() from public, anon, authenticated;
revoke all on function public.cms_revisions_guard() from public, anon, authenticated;
revoke all on function public.cms_create_page(text, text, jsonb), public.cms_save_draft(uuid, jsonb, int), public.cms_publish(uuid, int),
  public.cms_restore_revision(uuid, uuid, boolean), public.cms_update_page_meta(uuid, text, text, text, text), public.cms_archive_page(uuid, boolean) from public, anon;
grant execute on function public.cms_create_page(text, text, jsonb), public.cms_save_draft(uuid, jsonb, int), public.cms_publish(uuid, int),
  public.cms_restore_revision(uuid, uuid, boolean), public.cms_update_page_meta(uuid, text, text, text, text), public.cms_archive_page(uuid, boolean) to authenticated;
revoke all on function public.cms_validate_content(jsonb), public.cms_allowed_section_types() from public;
grant execute on function public.cms_validate_content(jsonb), public.cms_allowed_section_types() to anon, authenticated;
revoke all on function public.cms_get_published(text) from public;
grant execute on function public.cms_get_published(text) to anon, authenticated;

insert into public.app_migrations (name) values ('20261229_cms_foundation') on conflict do nothing;
