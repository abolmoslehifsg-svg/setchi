-- Idempotency hardening for public.create_order (additive; earlier migrations are untouched).
--   * orders.request_hash: sha256 of the effective request, written by create_order. NULL for orders created before
--     this migration (those keep the old behaviour on a key replay).
-- Apply order: this file, THEN supabase/commerce.sql (re-runnable). commerce.sql drops and re-creates create_order:
-- the new function has no `default null` on p_note / p_idempotency_key (the key is mandatory) and PostgreSQL cannot
-- remove parameter defaults with CREATE OR REPLACE. Callers must pass all four arguments (the app already does).
-- Safe to re-run. The unique index orders_user_idempotency_key is NOT touched.
alter table public.orders add column if not exists request_hash text;

create table if not exists public.app_migrations (name text primary key, applied_at timestamptz not null default now());
insert into public.app_migrations (name) values ('20261216_idempotency_request_hash') on conflict do nothing;
