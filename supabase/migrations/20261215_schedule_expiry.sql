-- Schedules the release of expired order reservations (every minute) with Supabase Cron (pg_cron).
-- Requires supabase/commerce.sql to be applied first (run_expire_pending_orders lives there).
-- Safe to re-run. When pg_cron is not available the migration only prints a NOTICE: in that case
-- the scheduler is NOT configured and reservations stay held until expire_pending_orders() is called
-- by another scheduler (see MIGRATION_GUIDE.md).
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available on this database: order expiry is NOT scheduled';
    return;
  end if;
  create extension if not exists pg_cron;
  if to_regprocedure('public.run_expire_pending_orders()') is null then
    raise exception 'apply supabase/commerce.sql before this migration';
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'setchi-expire-pending-orders';
  perform cron.schedule('setchi-expire-pending-orders', '* * * * *', 'select public.run_expire_pending_orders()');
end $$;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261215_schedule_expiry') on conflict do nothing;
