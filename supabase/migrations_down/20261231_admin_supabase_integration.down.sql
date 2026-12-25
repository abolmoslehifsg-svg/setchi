-- MANUAL ROLLBACK of 20261231_admin_supabase_integration.sql. DESTRUCTIVE for site_outfits, style_comments, style_comment_votes, site_visits and
-- admin_audit_log (their rows are deleted with the tables). Export them first if needed. Roles/sellers changed through the new functions stay as they are.
begin;
drop function if exists public.comment_vote_counts(text, text);
drop function if exists public.admin_set_user_role(uuid, text);
drop function if exists public.admin_list_team();
drop function if exists public.admin_list_orders(text, int, int);
drop function if exists public.admin_set_seller_status(uuid, text, numeric);
drop function if exists public.admin_list_sellers(text);
drop function if exists public.admin_dashboard_stats();
drop function if exists public.record_visit(text);
drop table if exists public.style_comment_votes;
drop table if exists public.style_comments;
drop table if exists public.site_outfits;
drop table if exists public.site_visits;
drop table if exists public.admin_audit_log;
delete from public.app_migrations where name = '20261231_admin_supabase_integration';
commit;
