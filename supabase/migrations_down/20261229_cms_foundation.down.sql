-- MANUAL ROLLBACK of 20261229_cms_foundation.sql. DESTROYS all CMS pages, revisions and the audit log (they live only in these tables).
-- Export them first (select * from public.cms_pages / cms_page_revisions) if you need them. Nothing outside the CMS is touched.
begin;
drop function if exists public.cms_get_published(text);
drop function if exists public.cms_archive_page(uuid, boolean);
drop function if exists public.cms_update_page_meta(uuid, text, text, text, text);
drop function if exists public.cms_restore_revision(uuid, uuid, boolean);
drop function if exists public.cms_publish(uuid, int);
drop function if exists public.cms_save_draft(uuid, jsonb, int);
drop function if exists public.cms_create_page(text, text, jsonb);
drop table if exists public.cms_audit_log;
alter table if exists public.cms_pages drop constraint if exists cms_pages_published_revision_fk, drop constraint if exists cms_pages_draft_revision_fk;
drop table if exists public.cms_page_revisions;
drop table if exists public.cms_pages;
drop function if exists public.cms_revisions_guard();
drop function if exists public._cms_guard();
drop function if exists public.cms_validate_content(jsonb);
drop function if exists public.cms_allowed_section_types();
delete from public.app_migrations where name = '20261229_cms_foundation';
commit;
