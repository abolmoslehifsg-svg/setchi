-- DESTRUCTIVE: drops saved wardrobe combos/prefs (user_wardrobe_state). Wardrobe items, addresses, refunds and storage objects are NOT deleted.
drop function if exists public.admin_reconcile(), public.admin_list_settlements(), public.admin_list_payment_attempts(text), public.admin_finance_summary(),
  public.my_order_tracking(uuid), public.admin_update_tracking(uuid, text, text), public.admin_confirm_delivery(uuid), public.admin_list_shipments(text, int, int),
  public.admin_cancel_order(uuid), public.admin_order_detail(uuid), public.admin_decide_refund(uuid, text), public.admin_list_refunds(text),
  public.my_refunds(), public.request_refund(uuid, bigint, text);
drop trigger if exists addresses_guard on public.addresses;
drop function if exists public.addresses_guard();
drop trigger if exists wardrobe_items_limit on public.wardrobe_items;
drop function if exists public.wardrobe_items_limit();
drop table if exists public.user_wardrobe_state;
alter table public.wardrobe_items drop constraint if exists wardrobe_items_shape;
delete from public.app_migrations where name = '20261233_commerce_admin_wardrobe';
-- storage policies on bucket wardrobe-photos are left in place (remove manually after reviewing the objects).
