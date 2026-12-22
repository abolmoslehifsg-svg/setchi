-- ============================================================================================================================
-- SETCHI PRODUCTION DRIFT AUDIT  (v7.1)  — STRICTLY READ-ONLY: one SELECT statement, no data returned except counts and
-- structural metadata (no customer, seller or order content). Safe to run in the Supabase SQL editor of the production project.
--
-- It compares the live database with the objects that supabase/schema.sql + rls.sql + commerce.sql + ALL migrations create.
-- The EXPECTED lists below are GENERATED from a clean, fully migrated database by `node scripts/gen-drift-expectations.mjs`
-- (a unit test fails when they go stale). Do not edit the generated blocks by hand.
--
-- Result statuses:
--   PASS          the live object exists and matches the expectation exactly
--   FAIL          the object exists but differs (type, grant, SECURITY DEFINER flag, search_path, policy/trigger/index definition ...)
--   MISSING       a required object does not exist (never reported as PASS)
--   UNEXPECTED    an object/grant/column exists that the repository does not create
--   WARNING       data or configuration smells that need a look (counts only)
--   MANUAL_CHECK  cannot be decided by SQL alone, or the Postgres major version differs so deparsed expressions are not comparable
-- A passing audit is NECESSARY, not sufficient: it proves structure, not behaviour. Run the staging tests in PRODUCTION_SYNC.md too.
-- ============================================================================================================================
with
meta(expected_pg_major) as (values (19)),
-- @@BEGIN migrations
exp_migrations(name, records_itself) as (values
  ('20261212_contract_fixes', true),
  ('20261213_seller_registration', true),
  ('20261214_money_bigint_orders', true),
  ('20261215_schedule_expiry', true),
  ('20261216_idempotency_request_hash', true),
  ('20261217_catalog_import', true),
  ('20261218_storefront_read_policies', true),
  ('20261219_inventory_stock_view', true),
  ('20261220_search_products', true),
  ('20261221_integrity_hardening', true),
  ('20261222_search_indexes', true),
  ('20261223_admin_products', true),
  ('20261224_seed_builtin_categories', false),
  ('20261225_reconcile_admin_and_storefront_security', false),
  ('20261226_style_advisor_profiles', true),
  ('20261227_seller_system', true),
  ('20261228_seller_security_hardening', true),
  ('20261229_cms_foundation', true),
  ('20261230_cms_site_settings', true)),
-- @@END migrations
-- @@BEGIN tables
exp_tables(tbl) as (values
  ('addresses'),
  ('app_migrations'),
  ('audit_logs'),
  ('brands'),
  ('cart_items'),
  ('carts'),
  ('categories'),
  ('cms_audit_log'),
  ('cms_page_revisions'),
  ('cms_pages'),
  ('commissions'),
  ('inventory'),
  ('job_runs'),
  ('ledger_entries'),
  ('notifications'),
  ('order_items'),
  ('orders'),
  ('payment_attempts'),
  ('payments'),
  ('platform_settings'),
  ('product_images'),
  ('product_variants'),
  ('products'),
  ('profiles'),
  ('refunds'),
  ('seller_orders'),
  ('sellers'),
  ('settlements'),
  ('shipments'),
  ('style_profiles'),
  ('wardrobe_items'),
  ('wishlists')),
-- @@END tables
-- @@BEGIN columns
exp_columns(tbl, col, typ) as (values
  ('addresses', 'id', 'uuid'),
  ('addresses', 'user_id', 'uuid'),
  ('addresses', 'title', 'text'),
  ('addresses', 'full_name', 'text'),
  ('addresses', 'phone', 'text'),
  ('addresses', 'province', 'text'),
  ('addresses', 'city', 'text'),
  ('addresses', 'address_line', 'text'),
  ('addresses', 'postal_code', 'text'),
  ('addresses', 'is_default', 'boolean'),
  ('addresses', 'created_at', 'timestamp with time zone'),
  ('app_migrations', 'name', 'text'),
  ('app_migrations', 'applied_at', 'timestamp with time zone'),
  ('audit_logs', 'id', 'uuid'),
  ('audit_logs', 'actor_id', 'uuid'),
  ('audit_logs', 'action', 'text'),
  ('audit_logs', 'entity', 'text'),
  ('audit_logs', 'entity_id', 'text'),
  ('audit_logs', 'meta', 'jsonb'),
  ('audit_logs', 'created_at', 'timestamp with time zone'),
  ('brands', 'id', 'uuid'),
  ('brands', 'slug', 'text'),
  ('brands', 'name', 'text'),
  ('brands', 'name_fa', 'text'),
  ('cart_items', 'id', 'uuid'),
  ('cart_items', 'cart_id', 'uuid'),
  ('cart_items', 'variant_id', 'uuid'),
  ('cart_items', 'quantity', 'integer'),
  ('carts', 'id', 'uuid'),
  ('carts', 'user_id', 'uuid'),
  ('carts', 'updated_at', 'timestamp with time zone'),
  ('categories', 'id', 'uuid'),
  ('categories', 'slug', 'text'),
  ('categories', 'name_fa', 'text'),
  ('categories', 'name_en', 'text'),
  ('categories', 'parent_id', 'uuid'),
  ('categories', 'sort_order', 'integer'),
  ('cms_audit_log', 'id', 'bigint'),
  ('cms_audit_log', 'actor', 'uuid'),
  ('cms_audit_log', 'action', 'text'),
  ('cms_audit_log', 'page_id', 'uuid'),
  ('cms_audit_log', 'revision_id', 'uuid'),
  ('cms_audit_log', 'detail', 'jsonb'),
  ('cms_audit_log', 'created_at', 'timestamp with time zone'),
  ('cms_page_revisions', 'id', 'uuid'),
  ('cms_page_revisions', 'page_id', 'uuid'),
  ('cms_page_revisions', 'revision_number', 'integer'),
  ('cms_page_revisions', 'version', 'integer'),
  ('cms_page_revisions', 'schema_version', 'integer'),
  ('cms_page_revisions', 'content', 'jsonb'),
  ('cms_page_revisions', 'status', 'text'),
  ('cms_page_revisions', 'note', 'text'),
  ('cms_page_revisions', 'created_by', 'uuid'),
  ('cms_page_revisions', 'created_at', 'timestamp with time zone'),
  ('cms_page_revisions', 'updated_at', 'timestamp with time zone'),
  ('cms_page_revisions', 'published_at', 'timestamp with time zone'),
  ('cms_pages', 'id', 'uuid'),
  ('cms_pages', 'slug', 'text'),
  ('cms_pages', 'title', 'text'),
  ('cms_pages', 'status', 'text'),
  ('cms_pages', 'published_revision_id', 'uuid'),
  ('cms_pages', 'draft_revision_id', 'uuid'),
  ('cms_pages', 'seo_title', 'text'),
  ('cms_pages', 'seo_description', 'text'),
  ('cms_pages', 'og_image', 'text'),
  ('cms_pages', 'created_by', 'uuid'),
  ('cms_pages', 'created_at', 'timestamp with time zone'),
  ('cms_pages', 'updated_at', 'timestamp with time zone'),
  ('commissions', 'id', 'uuid'),
  ('commissions', 'seller_order_id', 'uuid'),
  ('commissions', 'amount', 'bigint'),
  ('commissions', 'pct', 'numeric(5,2)'),
  ('commissions', 'created_at', 'timestamp with time zone'),
  ('inventory', 'variant_id', 'uuid'),
  ('inventory', 'quantity', 'integer'),
  ('inventory', 'reserved', 'integer'),
  ('inventory', 'updated_at', 'timestamp with time zone'),
  ('job_runs', 'id', 'bigint'),
  ('job_runs', 'job', 'text'),
  ('job_runs', 'started_at', 'timestamp with time zone'),
  ('job_runs', 'finished_at', 'timestamp with time zone'),
  ('job_runs', 'ok', 'boolean'),
  ('job_runs', 'affected', 'integer'),
  ('job_runs', 'error', 'text'),
  ('ledger_entries', 'id', 'bigint'),
  ('ledger_entries', 'journal_id', 'uuid'),
  ('ledger_entries', 'journal_key', 'text'),
  ('ledger_entries', 'entry_type', 'text'),
  ('ledger_entries', 'account', 'text'),
  ('ledger_entries', 'direction', 'text'),
  ('ledger_entries', 'amount', 'bigint'),
  ('ledger_entries', 'currency', 'text'),
  ('ledger_entries', 'order_id', 'uuid'),
  ('ledger_entries', 'seller_order_id', 'uuid'),
  ('ledger_entries', 'seller_id', 'uuid'),
  ('ledger_entries', 'created_at', 'timestamp with time zone'),
  ('notifications', 'id', 'uuid'),
  ('notifications', 'user_id', 'uuid'),
  ('notifications', 'title', 'text'),
  ('notifications', 'body', 'text'),
  ('notifications', 'read_at', 'timestamp with time zone'),
  ('notifications', 'created_at', 'timestamp with time zone'),
  ('order_items', 'id', 'uuid'),
  ('order_items', 'order_id', 'uuid'),
  ('order_items', 'seller_order_id', 'uuid'),
  ('order_items', 'variant_id', 'uuid'),
  ('order_items', 'product_title_fa', 'text'),
  ('order_items', 'size', 'text'),
  ('order_items', 'color', 'text'),
  ('order_items', 'unit_price', 'bigint'),
  ('order_items', 'quantity', 'integer'),
  ('order_items', 'line_total', 'bigint'),
  ('orders', 'id', 'uuid'),
  ('orders', 'user_id', 'uuid'),
  ('orders', 'status', 'order_status'),
  ('orders', 'address_snapshot', 'jsonb'),
  ('orders', 'subtotal', 'bigint'),
  ('orders', 'shipping_total', 'bigint'),
  ('orders', 'discount_total', 'bigint'),
  ('orders', 'grand_total', 'bigint'),
  ('orders', 'currency', 'text'),
  ('orders', 'note', 'text'),
  ('orders', 'order_code', 'text'),
  ('orders', 'idempotency_key', 'text'),
  ('orders', 'request_hash', 'text'),
  ('orders', 'expires_at', 'timestamp with time zone'),
  ('orders', 'stock_state', 'text'),
  ('orders', 'created_at', 'timestamp with time zone'),
  ('orders', 'updated_at', 'timestamp with time zone'),
  ('payment_attempts', 'id', 'uuid'),
  ('payment_attempts', 'order_id', 'uuid'),
  ('payment_attempts', 'gateway', 'text'),
  ('payment_attempts', 'gateway_ref', 'text'),
  ('payment_attempts', 'amount', 'bigint'),
  ('payment_attempts', 'status', 'text'),
  ('payment_attempts', 'created_at', 'timestamp with time zone'),
  ('payment_attempts', 'settled_at', 'timestamp with time zone'),
  ('payments', 'id', 'uuid'),
  ('payments', 'order_id', 'uuid'),
  ('payments', 'status', 'payment_status'),
  ('payments', 'amount', 'bigint'),
  ('payments', 'gateway', 'text'),
  ('payments', 'gateway_ref', 'text'),
  ('payments', 'raw_callback', 'jsonb'),
  ('payments', 'paid_at', 'timestamp with time zone'),
  ('payments', 'created_at', 'timestamp with time zone'),
  ('platform_settings', 'key', 'text'),
  ('platform_settings', 'value_bigint', 'bigint'),
  ('product_images', 'id', 'uuid'),
  ('product_images', 'product_id', 'uuid'),
  ('product_images', 'url', 'text'),
  ('product_images', 'sort_order', 'integer'),
  ('product_images', 'storage_path', 'text'),
  ('product_variants', 'id', 'uuid'),
  ('product_variants', 'product_id', 'uuid'),
  ('product_variants', 'sku', 'text'),
  ('product_variants', 'size', 'text'),
  ('product_variants', 'color', 'text'),
  ('product_variants', 'price', 'bigint'),
  ('product_variants', 'compare_at_price', 'bigint'),
  ('product_variants', 'weight_grams', 'integer'),
  ('product_variants', 'is_active', 'boolean'),
  ('products', 'id', 'uuid'),
  ('products', 'seller_id', 'uuid'),
  ('products', 'category_id', 'uuid'),
  ('products', 'brand_id', 'uuid'),
  ('products', 'title', 'text'),
  ('products', 'title_fa', 'text'),
  ('products', 'description', 'text'),
  ('products', 'description_fa', 'text'),
  ('products', 'status', 'product_status'),
  ('products', 'fabric', 'text'),
  ('products', 'tags', 'text[]'),
  ('products', 'external_ref', 'text'),
  ('products', 'created_at', 'timestamp with time zone'),
  ('products', 'updated_at', 'timestamp with time zone'),
  ('products', 'review_note', 'text'),
  ('profiles', 'id', 'uuid'),
  ('profiles', 'role', 'user_role'),
  ('profiles', 'display_name', 'text'),
  ('profiles', 'phone', 'text'),
  ('profiles', 'avatar_url', 'text'),
  ('profiles', 'is_banned', 'boolean'),
  ('profiles', 'created_at', 'timestamp with time zone'),
  ('profiles', 'updated_at', 'timestamp with time zone'),
  ('refunds', 'id', 'uuid'),
  ('refunds', 'order_id', 'uuid'),
  ('refunds', 'seller_order_id', 'uuid'),
  ('refunds', 'order_item_id', 'uuid'),
  ('refunds', 'status', 'text'),
  ('refunds', 'amount', 'bigint'),
  ('refunds', 'reason', 'text'),
  ('refunds', 'evidence_urls', 'text[]'),
  ('refunds', 'created_at', 'timestamp with time zone'),
  ('seller_orders', 'id', 'uuid'),
  ('seller_orders', 'order_id', 'uuid'),
  ('seller_orders', 'seller_id', 'uuid'),
  ('seller_orders', 'status', 'seller_order_status'),
  ('seller_orders', 'items_subtotal', 'bigint'),
  ('seller_orders', 'shipping_fee', 'bigint'),
  ('seller_orders', 'commission_pct', 'numeric(5,2)'),
  ('seller_orders', 'commission_amount', 'bigint'),
  ('seller_orders', 'seller_net', 'bigint'),
  ('seller_orders', 'created_at', 'timestamp with time zone'),
  ('sellers', 'id', 'uuid'),
  ('sellers', 'owner_id', 'uuid'),
  ('sellers', 'shop_name', 'text'),
  ('sellers', 'slug', 'text'),
  ('sellers', 'description', 'text'),
  ('sellers', 'logo_url', 'text'),
  ('sellers', 'banner_url', 'text'),
  ('sellers', 'phone', 'text'),
  ('sellers', 'city', 'text'),
  ('sellers', 'status', 'seller_status'),
  ('sellers', 'commission_pct', 'numeric(5,2)'),
  ('sellers', 'payout_info', 'jsonb'),
  ('sellers', 'legal_info', 'jsonb'),
  ('sellers', 'created_at', 'timestamp with time zone'),
  ('sellers', 'updated_at', 'timestamp with time zone'),
  ('settlements', 'id', 'uuid'),
  ('settlements', 'seller_id', 'uuid'),
  ('settlements', 'amount', 'bigint'),
  ('settlements', 'status', 'text'),
  ('settlements', 'period_start', 'date'),
  ('settlements', 'period_end', 'date'),
  ('settlements', 'paid_at', 'timestamp with time zone'),
  ('settlements', 'created_at', 'timestamp with time zone'),
  ('shipments', 'id', 'uuid'),
  ('shipments', 'seller_order_id', 'uuid'),
  ('shipments', 'status', 'text'),
  ('shipments', 'carrier', 'text'),
  ('shipments', 'tracking_code', 'text'),
  ('shipments', 'shipped_at', 'timestamp with time zone'),
  ('shipments', 'delivered_at', 'timestamp with time zone'),
  ('shipments', 'created_at', 'timestamp with time zone'),
  ('style_profiles', 'user_id', 'uuid'),
  ('style_profiles', 'profile', 'jsonb'),
  ('style_profiles', 'photo_path', 'text'),
  ('style_profiles', 'created_at', 'timestamp with time zone'),
  ('style_profiles', 'updated_at', 'timestamp with time zone'),
  ('wardrobe_items', 'id', 'uuid'),
  ('wardrobe_items', 'user_id', 'uuid'),
  ('wardrobe_items', 'image_url', 'text'),
  ('wardrobe_items', 'name', 'text'),
  ('wardrobe_items', 'category', 'text'),
  ('wardrobe_items', 'main_color', 'text'),
  ('wardrobe_items', 'style', 'text'),
  ('wardrobe_items', 'season', 'text'),
  ('wardrobe_items', 'fit', 'text'),
  ('wardrobe_items', 'meta', 'jsonb'),
  ('wardrobe_items', 'created_at', 'timestamp with time zone'),
  ('wishlists', 'user_id', 'uuid'),
  ('wishlists', 'product_id', 'uuid'),
  ('wishlists', 'created_at', 'timestamp with time zone')),
-- @@END columns
-- @@BEGIN functions
exp_functions(name, args, secdef, pinned, anon_x, auth_x, public_x) as (values
  ('_admin_guard', '', true, true, false, false, false),
  ('_cms_guard', '', true, true, false, false, false),
  ('_ledger_immutable', '', false, false, true, true, true),
  ('_order_is_paid_state', 'p_order uuid', true, true, true, true, false),
  ('_post_payment_journal', 'p_order uuid, p_key text', true, true, false, false, false),
  ('_release_reservation', 'p_order uuid', true, true, false, false, false),
  ('_seller_ctx', '', true, true, false, false, false),
  ('_seller_order_for_caller', 'p_seller_order_id uuid', true, true, false, false, false),
  ('admin_bulk_price', 'p_category_slug text, p_mode text, p_percent numeric', true, true, false, true, false),
  ('admin_delete_product', 'p_id uuid', true, true, false, true, false),
  ('admin_list_orphan_images', '', true, true, false, true, false),
  ('admin_review_product', 'p_id uuid, p_approve boolean, p_note text', true, true, false, true, false),
  ('admin_save_product', 'p_product jsonb', true, true, false, true, false),
  ('admin_set_product_status', 'p_id uuid, p_status text', true, true, false, true, false),
  ('cancel_order', 'p_order_id uuid', true, true, false, true, false),
  ('claim_seller_role', '', true, true, false, true, false),
  ('cms_allowed_section_types', '', false, true, true, true, false),
  ('cms_archive_page', 'p_page_id uuid, p_archived boolean', true, true, false, true, false),
  ('cms_create_page', 'p_slug text, p_title text, p_content jsonb', true, true, false, true, false),
  ('cms_get_published', 'p_slug text', true, true, true, true, false),
  ('cms_publish', 'p_page_id uuid, p_expected_version integer', true, true, false, true, false),
  ('cms_publish_site_settings', 'p_settings jsonb, p_expected_revision integer', true, true, false, true, false),
  ('cms_restore_revision', 'p_page_id uuid, p_revision_id uuid, p_publish boolean', true, true, false, true, false),
  ('cms_revisions_guard', '', false, true, false, false, false),
  ('cms_save_draft', 'p_page_id uuid, p_content jsonb, p_expected_version integer', true, true, false, true, false),
  ('cms_update_page_meta', 'p_page_id uuid, p_title text, p_seo_title text, p_seo_description text, p_og_image text', true, true, false, true, false),
  ('cms_validate_content', 'p jsonb', false, true, true, true, false),
  ('cms_validate_site_settings', 'p jsonb', false, true, true, true, false),
  ('confirm_order_paid', 'p_order_id uuid, p_gateway text, p_gateway_ref text, p_amount bigint', true, true, false, false, false),
  ('create_order', 'p_address jsonb, p_items jsonb, p_note text, p_idempotency_key text', true, true, false, true, false),
  ('expire_pending_orders', '', true, true, false, true, false),
  ('fa_norm', 't text', false, false, true, true, false),
  ('get_seller_private', 'sid uuid', true, true, false, true, false),
  ('handle_new_user', '', true, true, false, false, false),
  ('images_guard_seller_changes', '', false, true, true, true, true),
  ('import_sample_catalog', 'p_seller_id uuid, p_payload jsonb, p_status product_status', true, true, false, false, false),
  ('inventory_guard_reserved', '', false, true, true, true, true),
  ('is_admin', '', true, true, true, true, false),
  ('is_api_caller', '', false, false, true, true, true),
  ('is_not_banned', '', true, true, true, true, false),
  ('my_approved_seller_id', '', true, true, false, true, false),
  ('my_is_banned', '', true, true, true, true, false),
  ('my_role', '', true, true, true, true, false),
  ('new_order_code', '', false, false, false, false, false),
  ('normalize_iran_mobile', 'p text', false, false, true, true, true),
  ('owns_seller', 'sid uuid', true, true, true, true, false),
  ('post_journal', 'p_key text, p_lines jsonb', true, true, false, false, false),
  ('products_guard_seller_changes', '', false, true, true, true, true),
  ('reconcile_ledger', '', true, true, false, false, false),
  ('record_payment_attempt', 'p_order_id uuid, p_gateway text, p_gateway_ref text', true, true, false, false, false),
  ('register_seller', 'p_shop_name text, p_slug text, p_phone text, p_city text, p_description text', true, true, false, true, false),
  ('run_expire_pending_orders', '', true, true, false, false, false),
  ('search_storefront_products', 'p_query text, p_category text, p_color text, p_size text, p_min_price bigint, p_max_price bigint, p_limit integer, p_offset integer', true, true, true, true, false),
  ('seller_dashboard_stats', 'p_low_stock integer', true, true, false, true, false),
  ('seller_get_product', 'p_id uuid', true, true, false, true, false),
  ('seller_is_approved', 'sid uuid', true, true, true, true, false),
  ('seller_is_listed', 'sid uuid', true, true, true, true, false),
  ('seller_list_orders', 'p_status text, p_limit integer, p_offset integer', true, true, false, true, false),
  ('seller_list_products', 'p_search text, p_status text, p_sort text, p_limit integer, p_offset integer', true, true, false, true, false),
  ('seller_save_product', 'p_product jsonb', true, true, false, true, false),
  ('seller_set_order_status', 'p_seller_order_id uuid, p_new_status seller_order_status', true, true, false, true, false),
  ('seller_set_product_inactive', 'p_id uuid', true, true, false, true, false),
  ('seller_ship_order', 'p_seller_order_id uuid, p_carrier text, p_tracking_code text', true, true, false, true, false),
  ('sellers_guard_protected_columns', '', true, true, false, false, false),
  ('set_sample_catalog_status', 'p_seller_id uuid, p_status product_status', true, true, false, false, false),
  ('settle_payment_attempt', 'p_gateway text, p_gateway_ref text, p_status text', true, true, false, false, false),
  ('style_profiles_touch', '', false, false, true, true, true),
  ('variants_guard_seller_changes', '', false, true, true, true, true)),
-- @@END functions
-- @@BEGIN triggers
exp_triggers(tbl, name, timing, events, lvl, fn, enabled) as (values
  ('cms_page_revisions', 'cms_revisions_guard_trg', 'BEFORE', 'DELETE or UPDATE', 'ROW', 'cms_revisions_guard', 'O'),
  ('inventory', 'inventory_guard_reserved', 'BEFORE', 'INSERT or DELETE or UPDATE', 'ROW', 'inventory_guard_reserved', 'O'),
  ('ledger_entries', 'ledger_no_truncate', 'BEFORE', 'TRUNCATE', 'STATEMENT', '_ledger_immutable', 'O'),
  ('ledger_entries', 'ledger_no_update', 'BEFORE', 'DELETE or UPDATE', 'ROW', '_ledger_immutable', 'O'),
  ('product_images', 'images_guard_seller_changes', 'BEFORE', 'INSERT or DELETE or UPDATE', 'ROW', 'images_guard_seller_changes', 'O'),
  ('product_variants', 'variants_guard_seller_changes', 'BEFORE', 'INSERT or DELETE or UPDATE', 'ROW', 'variants_guard_seller_changes', 'O'),
  ('products', 'products_guard_seller_changes', 'BEFORE', 'INSERT or UPDATE', 'ROW', 'products_guard_seller_changes', 'O'),
  ('sellers', 'sellers_guard_protected_columns', 'BEFORE', 'UPDATE', 'ROW', 'sellers_guard_protected_columns', 'O'),
  ('style_profiles', 'style_profiles_touch', 'BEFORE', 'UPDATE', 'ROW', 'style_profiles_touch', 'O')),
-- @@END triggers
-- @@BEGIN rls
exp_rls(tbl, rls, forced) as (values
  ('addresses', true, false),
  ('app_migrations', true, false),
  ('audit_logs', true, false),
  ('brands', true, false),
  ('cart_items', true, false),
  ('carts', true, false),
  ('categories', true, false),
  ('cms_audit_log', true, false),
  ('cms_page_revisions', true, false),
  ('cms_pages', true, false),
  ('commissions', true, false),
  ('inventory', true, false),
  ('job_runs', true, false),
  ('ledger_entries', true, false),
  ('notifications', true, false),
  ('order_items', true, false),
  ('orders', true, false),
  ('payment_attempts', true, false),
  ('payments', true, false),
  ('platform_settings', true, false),
  ('product_images', true, false),
  ('product_variants', true, false),
  ('products', true, false),
  ('profiles', true, false),
  ('refunds', true, false),
  ('seller_orders', true, false),
  ('sellers', true, false),
  ('settlements', true, false),
  ('shipments', true, false),
  ('style_profiles', true, true),
  ('wardrobe_items', true, false),
  ('wishlists', true, false)),
-- @@END rls
-- @@BEGIN policies
exp_policies(tbl, name, cmd, roles, permissive, qual_md5, check_md5) as (values
  ('addresses', 'addresses_all_own', 'ALL', '{public}', 'PERMISSIVE', 'c3d04b0ff088d3469e682809f5a05d04', 'c3d04b0ff088d3469e682809f5a05d04'),
  ('audit_logs', 'audit_logs_admin', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('brands', 'brands_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('brands', 'brands_read', 'SELECT', '{public}', 'PERMISSIVE', 'b326b5062b2f0e69046810717534cb09', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cart_items', 'cart_items_own', 'ALL', '{public}', 'PERMISSIVE', 'b52b42d15c56365c87432256d339724b', 'b52b42d15c56365c87432256d339724b'),
  ('carts', 'carts_own', 'ALL', '{public}', 'PERMISSIVE', 'c3d04b0ff088d3469e682809f5a05d04', 'c3d04b0ff088d3469e682809f5a05d04'),
  ('categories', 'categories_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('categories', 'categories_read', 'SELECT', '{public}', 'PERMISSIVE', 'b326b5062b2f0e69046810717534cb09', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cms_audit_log', 'cms_audit_admin_read', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cms_page_revisions', 'cms_revisions_admin_read', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cms_page_revisions', 'cms_revisions_public_read', 'SELECT', '{public}', 'PERMISSIVE', '58aca9a2f1eb4723a1cfa8acc61c44bc', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cms_pages', 'cms_pages_admin_read', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('cms_pages', 'cms_pages_public_read', 'SELECT', '{public}', 'PERMISSIVE', 'ed67dbb49163a2286c9200809094ecf2', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('commissions', 'commissions_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('inventory', 'inventory_insert', 'INSERT', '{public}', 'PERMISSIVE', 'd41d8cd98f00b204e9800998ecf8427e', '8c28541ab512b39c1ae77f12eadc1232'),
  ('inventory', 'inventory_public_storefront_read', 'SELECT', '{anon,authenticated}', 'PERMISSIVE', '9d849d63111fcb6dfa8d4018fbec4779', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('inventory', 'inventory_read', 'SELECT', '{public}', 'PERMISSIVE', 'a74bc25676e32e13d89bedf7c6450ca6', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('inventory', 'inventory_update', 'UPDATE', '{public}', 'PERMISSIVE', '8c28541ab512b39c1ae77f12eadc1232', '8c28541ab512b39c1ae77f12eadc1232'),
  ('job_runs', 'job_runs_admin_read', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('ledger_entries', 'ledger_admin_read', 'SELECT', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('notifications', 'notifications_own', 'ALL', '{public}', 'PERMISSIVE', 'c3d04b0ff088d3469e682809f5a05d04', 'c3d04b0ff088d3469e682809f5a05d04'),
  ('order_items', 'order_items_party', 'SELECT', '{public}', 'PERMISSIVE', '7e0c358c4e6dd108585e84e04516fecd', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('orders', 'orders_own', 'SELECT', '{public}', 'PERMISSIVE', 'cce42c048deb70109af60f8699d09b4a', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('payment_attempts', 'payment_attempts_owner_read', 'SELECT', '{public}', 'PERMISSIVE', '511b0a99cef9f17c45c9ca8248e871fb', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('payments', 'payments_own', 'SELECT', '{public}', 'PERMISSIVE', '8fa559c0123b444b0415f1b0d4ff03a2', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('platform_settings', 'platform_settings_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('platform_settings', 'platform_settings_read', 'SELECT', '{public}', 'PERMISSIVE', 'b326b5062b2f0e69046810717534cb09', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images', 'product_images_read', 'SELECT', '{public}', 'PERMISSIVE', 'b9ea1b0a94559173e39be32cdce463d5', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images', 'product_images_write', 'ALL', '{public}', 'PERMISSIVE', '3acd1c7cf463c9e668c5ec43e0ee92e7', '3acd1c7cf463c9e668c5ec43e0ee92e7'),
  ('product_variants', 'product_variants_read', 'SELECT', '{public}', 'PERMISSIVE', '86149ccc023b959ad6018d54890d2a17', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_variants', 'product_variants_write', 'ALL', '{public}', 'PERMISSIVE', 'e644dc80701778b3cd78c56a4376a94c', 'e644dc80701778b3cd78c56a4376a94c'),
  ('products', 'products_read_active', 'SELECT', '{public}', 'PERMISSIVE', '4fab9b213bb76601375b005b78728006', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('products', 'products_seller_update', 'UPDATE', '{public}', 'PERMISSIVE', '065e2e835d0737323ac675ace2ca06c7', '498e0bf60c660a5d6f59bf29c1a64d7f'),
  ('products', 'products_seller_write', 'INSERT', '{public}', 'PERMISSIVE', 'd41d8cd98f00b204e9800998ecf8427e', '942a7c7c1a96d30d92b613b6043cb0fe'),
  ('profiles', 'profiles_select_own', 'SELECT', '{public}', 'PERMISSIVE', '45757129af8d14a9d4d0f800e3ea383d', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('profiles', 'profiles_update_own', 'UPDATE', '{public}', 'PERMISSIVE', '0232a2ebc6faaae0bb11c16a63287b79', '1ba6ba070410977eb4df4b8caa32d8a8'),
  ('refunds', 'refunds_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('seller_orders', 'seller_orders_party', 'SELECT', '{public}', 'PERMISSIVE', 'e370cb7693139ce1aaeced1d9790dc79', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('sellers', 'sellers_read_approved', 'SELECT', '{public}', 'PERMISSIVE', '8c5c68fcd6c3fe6556e8403e249a1868', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('sellers', 'sellers_update_own', 'UPDATE', '{public}', 'PERMISSIVE', '3ec8c179659b309fb82b1c130c22c151', '3ec8c179659b309fb82b1c130c22c151'),
  ('settlements', 'settlements_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('shipments', 'shipments_admin', 'ALL', '{public}', 'PERMISSIVE', '5533b5b0c6cb6bc41c771c2f6a2c8f37', '5533b5b0c6cb6bc41c771c2f6a2c8f37'),
  ('style_profiles', 'style_profiles_own_delete', 'DELETE', '{authenticated}', 'PERMISSIVE', 'c80a7b55709331dae62d366c366cce9c', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('style_profiles', 'style_profiles_own_insert', 'INSERT', '{authenticated}', 'PERMISSIVE', 'd41d8cd98f00b204e9800998ecf8427e', 'c80a7b55709331dae62d366c366cce9c'),
  ('style_profiles', 'style_profiles_own_select', 'SELECT', '{authenticated}', 'PERMISSIVE', 'c80a7b55709331dae62d366c366cce9c', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('style_profiles', 'style_profiles_own_update', 'UPDATE', '{authenticated}', 'PERMISSIVE', 'c80a7b55709331dae62d366c366cce9c', 'c80a7b55709331dae62d366c366cce9c'),
  ('wardrobe_items', 'wardrobe_own', 'ALL', '{public}', 'PERMISSIVE', 'c3d04b0ff088d3469e682809f5a05d04', 'c3d04b0ff088d3469e682809f5a05d04'),
  ('wishlists', 'wishlist_own', 'ALL', '{public}', 'PERMISSIVE', 'c3d04b0ff088d3469e682809f5a05d04', 'c3d04b0ff088d3469e682809f5a05d04')),
-- @@END policies
-- @@BEGIN indexes
exp_indexes(tbl, name, def_md5) as (values
  ('addresses', 'addresses_pkey', '8088a916f4a9ca26db6162456d424f07'),
  ('app_migrations', 'app_migrations_pkey', '2c431bd4e1c9568fae1c6eaecd3aa3ff'),
  ('audit_logs', 'audit_logs_pkey', 'cb0b1469945e61c76382704f92aa2ad0'),
  ('brands', 'brands_pkey', 'fd95b4ca3ab906e54cf06ba52bff0418'),
  ('brands', 'brands_slug_key', 'ebe4262ddec46ff93d48936ebbd85caa'),
  ('cart_items', 'cart_items_cart_id_variant_id_key', 'ffd065591c2bb36623bf23a4747ae611'),
  ('cart_items', 'cart_items_pkey', 'c7080e1369a87288071ede4f72c56292'),
  ('carts', 'carts_pkey', '7b8796a3cc3dec0057dbd0ec3f4a905e'),
  ('carts', 'carts_user_id_key', '6b7a5aae540829ddf86fb1f5fc64dc19'),
  ('categories', 'categories_pkey', 'd6a55698fe413288d1eb74bf165e39ae'),
  ('categories', 'categories_slug_key', '68e538fa31e1057d198dca9f060cd806'),
  ('cms_audit_log', 'cms_audit_log_pkey', '5214498fa332d6c0830c14ccca26660e'),
  ('cms_page_revisions', 'cms_page_revisions_page_id_revision_number_key', '36efaf619d2311853d102d26caabf2f0'),
  ('cms_page_revisions', 'cms_page_revisions_page_idx', '8bc121abd922ee506299ba833eb1b5c9'),
  ('cms_page_revisions', 'cms_page_revisions_pkey', '9b52e285055ad057a2768b4d50ab1861'),
  ('cms_pages', 'cms_pages_pkey', 'f4472e744c3b1d757a988a431470a023'),
  ('cms_pages', 'cms_pages_slug_key', '1b3dd20cd939e9cd8d750ae4b244cc71'),
  ('commissions', 'commissions_pkey', '24ec36184fd5b36505d9d969ec90cdbe'),
  ('inventory', 'inventory_pkey', 'e1643b2912e846d5aa8a5d290d633c22'),
  ('job_runs', 'job_runs_pkey', '0fe111ec9cb72872af90e93693931725'),
  ('ledger_entries', 'ledger_entries_journal_idx', '640d452afa8e08797600baf17211911d'),
  ('ledger_entries', 'ledger_entries_order_idx', '5cc79d58eb5238a8fc35400658db8b0a'),
  ('ledger_entries', 'ledger_entries_pkey', 'fd78c408844590e069a910a787a05f67'),
  ('notifications', 'notifications_pkey', 'ad6762960a7f7c2f0ffca1dbc612676c'),
  ('order_items', 'order_items_pkey', '35074a7b95d16a0508dc78b7614cfa25'),
  ('orders', 'idx_orders_user', 'b8eddbff624e48af6f8e96a9ed7fdf83'),
  ('orders', 'orders_order_code_key', '5688873768415c63b81461c5093577a6'),
  ('orders', 'orders_pkey', '92747cbe7cf7e0ccbc52172f778f6eb3'),
  ('orders', 'orders_user_idempotency_key', '7fc09282ba280b7f1af010fc33f96509'),
  ('payment_attempts', 'payment_attempts_gateway_gateway_ref_key', '7b119970b795667fcee79855aef7e02e'),
  ('payment_attempts', 'payment_attempts_pkey', 'b9c7517b2e120c5f799104dc001b8b63'),
  ('payments', 'payments_gateway_ref_key', '923ebbcfc8dd5b155e694eb49808f4a3'),
  ('payments', 'payments_pkey', 'ffef5231a03357b32cf1fe09756fb7b5'),
  ('platform_settings', 'platform_settings_pkey', '1ed0091e9547ab8660ffeb0ab1525681'),
  ('product_images', 'product_images_pkey', '3714a95ba45dda29306b3922411718d1'),
  ('product_variants', 'idx_variants_product_active_price', '034662bab8881a67dadf78e1497d4b3e'),
  ('product_variants', 'product_variants_pkey', '8e74c96bdda14a6c14d50285a6440e65'),
  ('product_variants', 'product_variants_product_id_size_color_key', '8bf4a9855914fc9dd47d8a7e41a321d1'),
  ('product_variants', 'product_variants_sku_key', '88deccb7682e0f62b6b2e2b4f3e7f516'),
  ('products', 'idx_products_active_category_created', 'c06244216ba2c630ee96dc26326b65f7'),
  ('products', 'idx_products_active_created', 'e1dfd63d58d2848744c86b24c2213f0d'),
  ('products', 'idx_products_seller', 'e014b58f5520f42d822ae3331a7d4dd0'),
  ('products', 'products_pkey', '508e3c8eb875a111d6244d1f67ac758b'),
  ('products', 'products_seller_external_ref_key', '86cdfc5a3ec9ff205f001e4cb41d5b00'),
  ('profiles', 'profiles_pkey', 'f3cc48a09d875444a4959a86860e8424'),
  ('refunds', 'refunds_pkey', 'ce544f332aa19a5c2e123d2319e17d10'),
  ('seller_orders', 'idx_seller_orders_seller', '2f958a15e63b2709655ce356e27455c1'),
  ('seller_orders', 'seller_orders_order_id_seller_id_key', '43ee03bb4ce94d87f32127fd990a207f'),
  ('seller_orders', 'seller_orders_pkey', 'c7de34754820189aa56c5644f5c142a7'),
  ('sellers', 'idx_sellers_approved', 'ea5b9eb1b3225ce8008b820ae46fcd87'),
  ('sellers', 'sellers_owner_id_key', 'e37c9dc77e062d48333eeae6e13e00ef'),
  ('sellers', 'sellers_pkey', '0094142417b18c35c8e1154086dec78f'),
  ('sellers', 'sellers_slug_key', '20a1f767fd453667810c79e3a006c77f'),
  ('settlements', 'settlements_pkey', '88fbf092526b556d7bc9e1c43dc7892a'),
  ('shipments', 'shipments_pkey', 'b74e3893a975cfb22109a38e2a3a89a1'),
  ('shipments', 'shipments_seller_order_key', '5a8e07132693327cd3a6eca0e1e31572'),
  ('style_profiles', 'style_profiles_pkey', 'c4ce17c4672d8c113ada5451bbff8f20'),
  ('wardrobe_items', 'idx_wardrobe_user', '71cd3c6ab24347ae496d5ee41905b5d6'),
  ('wardrobe_items', 'wardrobe_items_pkey', '7d35fd88f81e1cbbdfa256581f65992e'),
  ('wishlists', 'wishlists_pkey', 'e4ed085695e00d474f23b70d9ab232c1')),
-- @@END indexes
-- @@BEGIN constraints
exp_constraints(tbl, name, typ, def_md5) as (values
  ('addresses', 'addresses_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('addresses', 'addresses_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361'),
  ('app_migrations', 'app_migrations_pkey', 'p', '689fb110eca65e4aba41c8dff462560c'),
  ('audit_logs', 'audit_logs_actor_id_fkey', 'f', '307a4734fea503a425e0099e8e240690'),
  ('audit_logs', 'audit_logs_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('brands', 'brands_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('brands', 'brands_slug_key', 'u', '369fa75afcbba5e4252359de5f62d1bc'),
  ('cart_items', 'cart_items_cart_id_fkey', 'f', '1ddb42562ef35eca86653e009d2dca1c'),
  ('cart_items', 'cart_items_cart_id_variant_id_key', 'u', '9cde93e6c60fa700be082e44aed3a4dd'),
  ('cart_items', 'cart_items_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('cart_items', 'cart_items_quantity_check', 'c', '874e20ee0551d4613c4870334e2f539d'),
  ('cart_items', 'cart_items_variant_id_fkey', 'f', '05ccf706737bf46f1bda41bcebd813ee'),
  ('carts', 'carts_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('carts', 'carts_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361'),
  ('carts', 'carts_user_id_key', 'u', '19a44b632573fafcc70c26b00a3aa559'),
  ('categories', 'categories_parent_id_fkey', 'f', '87feb71c94c7b7e9c05d184e19d22ac6'),
  ('categories', 'categories_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('categories', 'categories_slug_key', 'u', '369fa75afcbba5e4252359de5f62d1bc'),
  ('cms_audit_log', 'cms_audit_log_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('cms_page_revisions', 'cms_page_revisions_created_by_fkey', 'f', 'cbc40630a931e016fd6604ab99e9dce3'),
  ('cms_page_revisions', 'cms_page_revisions_note_check', 'c', '89fcdc9f2a171e97ddcffdcfab6b19c5'),
  ('cms_page_revisions', 'cms_page_revisions_page_id_fkey', 'f', '1299194f908c5ff75e6717f544cb3623'),
  ('cms_page_revisions', 'cms_page_revisions_page_id_revision_number_key', 'u', '01adca16d9252f6a73303cbb27e1ede7'),
  ('cms_page_revisions', 'cms_page_revisions_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('cms_page_revisions', 'cms_page_revisions_revision_number_check', 'c', '112cb1196665b0a17c1dc01c9d1e2e80'),
  ('cms_page_revisions', 'cms_page_revisions_schema_version_check', 'c', '2b613c23b4395498af86c3baab4aface'),
  ('cms_page_revisions', 'cms_page_revisions_status_check', 'c', '27bc61c2dc142ae7a6dce20c4d46c8e4'),
  ('cms_pages', 'cms_pages_created_by_fkey', 'f', 'cbc40630a931e016fd6604ab99e9dce3'),
  ('cms_pages', 'cms_pages_draft_revision_fk', 'f', 'd3a1c20c103aa257a5660984f2c7d505'),
  ('cms_pages', 'cms_pages_og_image_check', 'c', 'd9decb36a4d619fb6d2c4180b00c82b2'),
  ('cms_pages', 'cms_pages_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('cms_pages', 'cms_pages_published_revision_fk', 'f', '38d9dbe00abf3b73cb42cbb5a9060c95'),
  ('cms_pages', 'cms_pages_seo_description_check', 'c', '06980d7cad07337c196d6768330d1df6'),
  ('cms_pages', 'cms_pages_seo_title_check', 'c', 'c680ddc24c679922ef1840664f97d4a9'),
  ('cms_pages', 'cms_pages_slug_check', 'c', '9c8a96ac336faaebd313628bd20419d7'),
  ('cms_pages', 'cms_pages_slug_key', 'u', '369fa75afcbba5e4252359de5f62d1bc'),
  ('cms_pages', 'cms_pages_status_check', 'c', 'bf3aa9fbd0410acc7d0d2d11d7cdd4de'),
  ('cms_pages', 'cms_pages_title_check', 'c', 'a240cdb4bec2ec2a296cf6b512b774c7'),
  ('commissions', 'commissions_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('commissions', 'commissions_seller_order_id_fkey', 'f', '7cc89019a1d238f7fbe854484a243eca'),
  ('inventory', 'inventory_check', 'c', '1593bd6b372fa5b63bcca57c267c50d4'),
  ('inventory', 'inventory_pkey', 'p', 'b654e042a5de20be3ef0044927b39d3c'),
  ('inventory', 'inventory_quantity_check', 'c', 'e15b97208a7d4d8a9be5fe37948d8382'),
  ('inventory', 'inventory_reserved_check', 'c', '46f15c94a5a71d7563e2700e41a07445'),
  ('inventory', 'inventory_variant_id_fkey', 'f', 'ec8236a5965fdfbce5e7091bd2f9753d'),
  ('job_runs', 'job_runs_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('ledger_entries', 'ledger_entries_account_check', 'c', '7220eed05f0d30ba10e4e2bae684f24e'),
  ('ledger_entries', 'ledger_entries_amount_check', 'c', '4b6594d51b24221fd533cbde328c7c2a'),
  ('ledger_entries', 'ledger_entries_check', 'c', '102e2d12d4cc4d8a6ff816f5a359fd6f'),
  ('ledger_entries', 'ledger_entries_currency_check', 'c', '613d605d785da74151c0df3a87c808be'),
  ('ledger_entries', 'ledger_entries_direction_check', 'c', 'fd09d98b36a70d7a72d0ff2cc516da92'),
  ('ledger_entries', 'ledger_entries_entry_type_check', 'c', '12b02e47152176a3f103a4d058873774'),
  ('ledger_entries', 'ledger_entries_order_id_fkey', 'f', 'cc49257926192b91a03641070d295f05'),
  ('ledger_entries', 'ledger_entries_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('ledger_entries', 'ledger_entries_seller_id_fkey', 'f', '17bb3e03ba3919791769c12094528d75'),
  ('ledger_entries', 'ledger_entries_seller_order_id_fkey', 'f', '0a5c6dd5d3bc430a9a66493208ec5ddc'),
  ('notifications', 'notifications_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('notifications', 'notifications_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361'),
  ('order_items', 'order_items_order_id_fkey', 'f', '80e67f9269fc7c0b25e6996b95b83cc7'),
  ('order_items', 'order_items_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('order_items', 'order_items_quantity_check', 'c', '874e20ee0551d4613c4870334e2f539d'),
  ('order_items', 'order_items_seller_order_id_fkey', 'f', '7cc89019a1d238f7fbe854484a243eca'),
  ('order_items', 'order_items_unit_price_positive', 'c', '31053a56d6fe63bdb87234e705442700'),
  ('order_items', 'order_items_variant_id_fkey', 'f', '05ccf706737bf46f1bda41bcebd813ee'),
  ('orders', 'orders_amounts_safe', 'c', '61fac1c7c963fa32e73a21af3a74207e'),
  ('orders', 'orders_currency_check', 'c', '613d605d785da74151c0df3a87c808be'),
  ('orders', 'orders_currency_irr', 'c', '613d605d785da74151c0df3a87c808be'),
  ('orders', 'orders_discount_total_check', 'c', '6d4f85a4f87a003a6a9f1904555e37a9'),
  ('orders', 'orders_grand_total_check', 'c', '6005e088d776f70885a8aae3edb69a83'),
  ('orders', 'orders_order_code_key', 'u', 'df01091cfdb40d2464cb087e2ac3c920'),
  ('orders', 'orders_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('orders', 'orders_shipping_total_check', 'c', 'e54d919af02b13c9595b958f7180f7b8'),
  ('orders', 'orders_stock_state_check', 'c', '78e5577f7fd5e8504a9954956bcc871b'),
  ('orders', 'orders_subtotal_check', 'c', 'fc6fa552c08111df0e5a5d9e9c814e47'),
  ('orders', 'orders_user_id_fkey', 'f', 'a6635998f95d048222885d195a231c21'),
  ('payment_attempts', 'payment_attempts_amount_check', 'c', '4b6594d51b24221fd533cbde328c7c2a'),
  ('payment_attempts', 'payment_attempts_gateway_check', 'c', '324836245e393d8da2f77307ea213e69'),
  ('payment_attempts', 'payment_attempts_gateway_gateway_ref_key', 'u', 'a9c2250c04fe676e185a6d67c1a2bb80'),
  ('payment_attempts', 'payment_attempts_gateway_ref_check', 'c', 'df484859378f28ed935e4ef6fc66bc23'),
  ('payment_attempts', 'payment_attempts_order_id_fkey', 'f', 'cc49257926192b91a03641070d295f05'),
  ('payment_attempts', 'payment_attempts_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('payment_attempts', 'payment_attempts_status_check', 'c', '86b6408b705d924572585d83888913e2'),
  ('payments', 'payments_order_id_fkey', 'f', '80e67f9269fc7c0b25e6996b95b83cc7'),
  ('payments', 'payments_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('platform_settings', 'platform_settings_pkey', 'p', '77c6326fc2bea3142b22b4e8c4aa340e'),
  ('platform_settings', 'platform_settings_value_bigint_check', 'c', 'e8aa043d9e07f76643d3c2bd9aa7924f'),
  ('product_images', 'product_images_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('product_images', 'product_images_product_id_fkey', 'f', '3360b8ee396a090467add02e93b0a9e6'),
  ('product_variants', 'product_variants_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('product_variants', 'product_variants_price_positive', 'c', 'da83062aa430999b4b21569b5d1f3a36'),
  ('product_variants', 'product_variants_price_safe', 'c', 'cd0e6a8e76a5c17331e035bd714107c8'),
  ('product_variants', 'product_variants_product_id_fkey', 'f', '3360b8ee396a090467add02e93b0a9e6'),
  ('product_variants', 'product_variants_product_id_size_color_key', 'u', '07b435896026765a535593e293a65fd8'),
  ('product_variants', 'product_variants_sku_key', 'u', '6c1b0e26d9eeeb59592e13bce2f8f2fb'),
  ('products', 'products_brand_id_fkey', 'f', 'db7839e7582e5a2d94bc963aa3ca2f72'),
  ('products', 'products_category_id_fkey', 'f', '504cfc106a69b1750c06ab8e7e384d78'),
  ('products', 'products_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('products', 'products_seller_id_fkey', 'f', 'b9003c81eabcc01edf98244a6d4dada2'),
  ('profiles', 'profiles_id_fkey', 'f', '252ab6939fc20a03a1f2d5460bb6342a'),
  ('profiles', 'profiles_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('refunds', 'refunds_order_id_fkey', 'f', 'cc49257926192b91a03641070d295f05'),
  ('refunds', 'refunds_order_item_id_fkey', 'f', 'ed92a1f0606e1e577355e6b6bbe9eefa'),
  ('refunds', 'refunds_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('refunds', 'refunds_seller_order_id_fkey', 'f', '0a5c6dd5d3bc430a9a66493208ec5ddc'),
  ('seller_orders', 'seller_orders_order_id_fkey', 'f', '80e67f9269fc7c0b25e6996b95b83cc7'),
  ('seller_orders', 'seller_orders_order_id_seller_id_key', 'u', '6a5b600f5baebb36514fca11de8445e9'),
  ('seller_orders', 'seller_orders_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('seller_orders', 'seller_orders_seller_id_fkey', 'f', '17bb3e03ba3919791769c12094528d75'),
  ('sellers', 'sellers_commission_pct_check', 'c', '8ff60237339a88ff7f194fa3c5aebd95'),
  ('sellers', 'sellers_owner_id_fkey', 'f', '9b37ec63b43cfb017bf46422319ef395'),
  ('sellers', 'sellers_owner_id_key', 'u', '2696303758d62555d9bda71e180868a4'),
  ('sellers', 'sellers_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('sellers', 'sellers_slug_key', 'u', '369fa75afcbba5e4252359de5f62d1bc'),
  ('settlements', 'settlements_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('settlements', 'settlements_seller_id_fkey', 'f', '17bb3e03ba3919791769c12094528d75'),
  ('shipments', 'shipments_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('shipments', 'shipments_seller_order_id_fkey', 'f', '7cc89019a1d238f7fbe854484a243eca'),
  ('style_profiles', 'style_profiles_photo_path', 'c', '04e71a5d7fcd2eba8260de33babc7832'),
  ('style_profiles', 'style_profiles_pkey', 'p', '88c0e257dd8c72e54128c3efb6521f24'),
  ('style_profiles', 'style_profiles_profile_is_object', 'c', 'b331025c18d9eb56a12a0d31265aa5a1'),
  ('style_profiles', 'style_profiles_profile_size', 'c', 'a00b6925c07c6b8404b88b0a352f2399'),
  ('style_profiles', 'style_profiles_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361'),
  ('wardrobe_items', 'wardrobe_items_pkey', 'p', 'fc8063647bc030cd9b08337bbdb3d950'),
  ('wardrobe_items', 'wardrobe_items_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361'),
  ('wishlists', 'wishlists_pkey', 'p', 'a131c586857c9536d2c401eb0098e56b'),
  ('wishlists', 'wishlists_product_id_fkey', 'f', '3360b8ee396a090467add02e93b0a9e6'),
  ('wishlists', 'wishlists_user_id_fkey', 'f', '675e50a7cbca17b67e322df6c8221361')),
-- @@END constraints
-- @@BEGIN buckets
exp_buckets(id, is_public, size_limit, mime) as (values
  ('product-images', true, 2097152::bigint, '{image/jpeg,image/png,image/webp}'),
  ('style-photos', false, 5242880::bigint, '{image/jpeg,image/png,image/webp}')),
-- @@END buckets
-- @@BEGIN storage_policies
exp_storage_policies(name, cmd, roles, qual_md5, check_md5) as (values
  ('product_images_admin_delete', 'DELETE', '{authenticated}', '183ac1e9633c116a5c919544e51cc618', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images_admin_insert', 'INSERT', '{authenticated}', 'd41d8cd98f00b204e9800998ecf8427e', '4f7eef731b50564668f45a3a50f4b50c'),
  ('product_images_admin_select', 'SELECT', '{authenticated}', '183ac1e9633c116a5c919544e51cc618', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images_admin_update', 'UPDATE', '{authenticated}', '183ac1e9633c116a5c919544e51cc618', '183ac1e9633c116a5c919544e51cc618'),
  ('product_images_seller_delete', 'DELETE', '{authenticated}', 'f70f3327d61a790ac66cbb1895553469', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images_seller_insert', 'INSERT', '{authenticated}', 'd41d8cd98f00b204e9800998ecf8427e', '0f8b8914269ad8cbd3de81a073ab32a5'),
  ('product_images_seller_select', 'SELECT', '{authenticated}', 'f70f3327d61a790ac66cbb1895553469', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('product_images_seller_update', 'UPDATE', '{authenticated}', 'f70f3327d61a790ac66cbb1895553469', '0f8b8914269ad8cbd3de81a073ab32a5'),
  ('style_photos_own_delete', 'DELETE', '{authenticated}', '440f7031bac88a856e09c26888feba5f', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('style_photos_own_insert', 'INSERT', '{authenticated}', 'd41d8cd98f00b204e9800998ecf8427e', '440f7031bac88a856e09c26888feba5f'),
  ('style_photos_own_select', 'SELECT', '{authenticated}', '440f7031bac88a856e09c26888feba5f', 'd41d8cd98f00b204e9800998ecf8427e'),
  ('style_photos_own_update', 'UPDATE', '{authenticated}', '440f7031bac88a856e09c26888feba5f', '440f7031bac88a856e09c26888feba5f')),
-- @@END storage_policies
-- @@BEGIN view
exp_view(name, def_md5, opts) as (values
  ('storefront_stock', '5917fb3c33ebd8a4ab608a3513092ee0', 'security_invoker=true')),
-- @@END view
-- @@BEGIN table_grants
exp_table_grants(tbl, grantee, privs) as (values
  ('addresses', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('addresses', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('app_migrations', 'anon', ''),
  ('app_migrations', 'authenticated', ''),
  ('audit_logs', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('audit_logs', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('brands', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('brands', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('cart_items', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('cart_items', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('carts', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('carts', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('categories', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('categories', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('cms_audit_log', 'anon', ''),
  ('cms_audit_log', 'authenticated', 'SELECT'),
  ('cms_page_revisions', 'anon', 'SELECT'),
  ('cms_page_revisions', 'authenticated', 'SELECT'),
  ('cms_pages', 'anon', 'SELECT'),
  ('cms_pages', 'authenticated', 'SELECT'),
  ('commissions', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('commissions', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('inventory', 'anon', ''),
  ('inventory', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('job_runs', 'anon', ''),
  ('job_runs', 'authenticated', 'SELECT'),
  ('ledger_entries', 'anon', ''),
  ('ledger_entries', 'authenticated', 'SELECT'),
  ('notifications', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('notifications', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('order_items', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('order_items', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('orders', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('orders', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('payment_attempts', 'anon', ''),
  ('payment_attempts', 'authenticated', 'SELECT'),
  ('payments', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('payments', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('platform_settings', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('platform_settings', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('product_images', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('product_images', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('product_variants', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('product_variants', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('products', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('products', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('profiles', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('profiles', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('refunds', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('refunds', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('seller_orders', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('seller_orders', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('sellers', 'anon', 'DELETE,INSERT,REFERENCES,TRIGGER,TRUNCATE,UPDATE'),
  ('sellers', 'authenticated', 'DELETE,INSERT,REFERENCES,TRIGGER,TRUNCATE,UPDATE'),
  ('settlements', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('settlements', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('shipments', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('shipments', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('storefront_stock', 'anon', 'SELECT'),
  ('storefront_stock', 'authenticated', 'SELECT'),
  ('style_profiles', 'anon', ''),
  ('style_profiles', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('wardrobe_items', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('wardrobe_items', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('wishlists', 'anon', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE'),
  ('wishlists', 'authenticated', 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE')),
-- @@END table_grants
-- @@BEGIN column_grants
exp_column_grants(tbl, col, grantee, priv) as (values
  ('inventory', 'quantity', 'anon', 'SELECT'),
  ('inventory', 'quantity', 'authenticated', 'SELECT'),
  ('inventory', 'reserved', 'anon', 'SELECT'),
  ('inventory', 'reserved', 'authenticated', 'SELECT'),
  ('inventory', 'variant_id', 'anon', 'SELECT'),
  ('inventory', 'variant_id', 'authenticated', 'SELECT'),
  ('sellers', 'banner_url', 'anon', 'SELECT'),
  ('sellers', 'banner_url', 'authenticated', 'SELECT'),
  ('sellers', 'city', 'anon', 'SELECT'),
  ('sellers', 'city', 'authenticated', 'SELECT'),
  ('sellers', 'commission_pct', 'anon', 'SELECT'),
  ('sellers', 'commission_pct', 'authenticated', 'SELECT'),
  ('sellers', 'created_at', 'anon', 'SELECT'),
  ('sellers', 'created_at', 'authenticated', 'SELECT'),
  ('sellers', 'description', 'anon', 'SELECT'),
  ('sellers', 'description', 'authenticated', 'SELECT'),
  ('sellers', 'id', 'anon', 'SELECT'),
  ('sellers', 'id', 'authenticated', 'SELECT'),
  ('sellers', 'logo_url', 'anon', 'SELECT'),
  ('sellers', 'logo_url', 'authenticated', 'SELECT'),
  ('sellers', 'owner_id', 'anon', 'SELECT'),
  ('sellers', 'owner_id', 'authenticated', 'SELECT'),
  ('sellers', 'shop_name', 'anon', 'SELECT'),
  ('sellers', 'shop_name', 'authenticated', 'SELECT'),
  ('sellers', 'slug', 'anon', 'SELECT'),
  ('sellers', 'slug', 'authenticated', 'SELECT'),
  ('sellers', 'status', 'anon', 'SELECT'),
  ('sellers', 'status', 'authenticated', 'SELECT'),
  ('sellers', 'updated_at', 'anon', 'SELECT'),
  ('sellers', 'updated_at', 'authenticated', 'SELECT')),
-- @@END column_grants

-- ---------------------------------------------------------------- actual state (catalog reads only)
act_mig(name) as (
  select (xpath('/row/name/text()', r))[1]::text
  from unnest(xpath('/table/row', query_to_xml(
    case when to_regclass('public.app_migrations') is null then 'select null::text as name where false' else 'select name from public.app_migrations' end,
    false, false, ''))) r),
act_tables as (select c.relname::text as tbl, c.oid, c.relrowsecurity, c.relforcerowsecurity from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')),
act_cols as (
  select c.relname::text as tbl, a.attname::text as col, format_type(a.atttypid, a.atttypmod) as typ
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped),
act_fn as (
  select p.proname::text as name, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as secdef,
         coalesce((select regexp_replace(c, '"', '', 'g') from unnest(p.proconfig) c where c like 'search_path=%'), '') as sp,
         has_function_privilege('anon', p.oid, 'execute') as anon_x, has_function_privilege('authenticated', p.oid, 'execute') as auth_x,
         exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_x
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
act_trg as (
  select c.relname::text as tbl, t.tgname::text as name,
         case when (t.tgtype & 64) > 0 then 'INSTEAD OF' when (t.tgtype & 2) > 0 then 'BEFORE' else 'AFTER' end as timing,
         concat_ws(' or ', case when (t.tgtype & 4) > 0 then 'INSERT' end, case when (t.tgtype & 8) > 0 then 'DELETE' end,
                           case when (t.tgtype & 16) > 0 then 'UPDATE' end, case when (t.tgtype & 32) > 0 then 'TRUNCATE' end) as events,
         case when (t.tgtype & 1) > 0 then 'ROW' else 'STATEMENT' end as lvl,
         (select p.proname::text from pg_proc p where p.oid = t.tgfoid) as fn, t.tgenabled::text as enabled
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relnamespace = 'public'::regnamespace and not t.tgisinternal),
act_pol as (
  select p.tablename::text as tbl, p.policyname::text as name, p.cmd::text as cmd, p.roles::text as roles, p.permissive::text as permissive,
         md5(regexp_replace(lower(coalesce(p.qual, '')), '\s+', '', 'g')) as qual_md5,
         md5(regexp_replace(lower(coalesce(p.with_check, '')), '\s+', '', 'g')) as check_md5,
         left(coalesce(p.qual, ''), 160) as qual_head
  from pg_policies p where p.schemaname = 'public'),
act_idx as (
  select i.tablename::text as tbl, i.indexname::text as name, md5(regexp_replace(lower(i.indexdef), '\s+', '', 'g')) as def_md5
  from pg_indexes i where i.schemaname = 'public'),
act_con as (
  select c.relname::text as tbl, k.conname::text as name, k.contype::text as typ,
         md5(regexp_replace(lower(pg_get_constraintdef(k.oid)), '\s+', '', 'g')) as def_md5
  from pg_constraint k join pg_class c on c.oid = k.conrelid
  where c.relnamespace = 'public'::regnamespace and k.contype in ('p', 'u', 'f', 'c', 'x')),
act_buckets as (
  select (xpath('/row/id/text()', r))[1]::text as id, (xpath('/row/p/text()', r))[1]::text::boolean as is_public,
         nullif((xpath('/row/sz/text()', r))[1]::text, '')::bigint as size_limit, coalesce((xpath('/row/mime/text()', r))[1]::text, '') as mime
  from unnest(xpath('/table/row', query_to_xml(
    case when to_regclass('storage.buckets') is null then 'select null::text as id, false as p, null::bigint as sz, null::text as mime where false'
         else 'select id::text as id, public as p, file_size_limit as sz, allowed_mime_types::text as mime from storage.buckets' end, false, false, ''))) r),
act_spol as (
  select p.policyname::text as name, p.cmd::text as cmd, p.roles::text as roles,
         md5(regexp_replace(lower(coalesce(p.qual, '')), '\s+', '', 'g')) as qual_md5,
         md5(regexp_replace(lower(coalesce(p.with_check, '')), '\s+', '', 'g')) as check_md5,
         (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(product-images|style-photos)' as ours
  from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'),
act_view as (
  select c.relname::text as name, md5(regexp_replace(lower(pg_get_viewdef(c.oid)), '\s+', '', 'g')) as def_md5, coalesce(array_to_string(c.reloptions, ','), '') as opts
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'),
act_tg as (
  select c.relname::text as tbl, r.g as grantee,
         coalesce(string_agg(pv.p, ',' order by pv.p) filter (where has_table_privilege(r.g, c.oid, pv.p)), '') as privs
  from pg_class c cross join (values ('anon'), ('authenticated')) r(g)
       cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pv(p)
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
  group by c.relname, r.g, c.oid),
act_cg as (
  select c.relname::text as tbl, a.attname::text as col, case x.grantee when 0 then 'public' else (select rolname::text from pg_roles where oid = x.grantee) end as grantee, x.privilege_type::text as priv
  from pg_attribute a join pg_class c on c.oid = a.attrelid cross join lateral aclexplode(a.attacl) x
  where c.relnamespace = 'public'::regnamespace and a.attnum > 0 and not a.attisdropped and a.attacl is not null
    and (x.grantee = 0 or (select rolname from pg_roles where oid = x.grantee) in ('anon', 'authenticated'))),
pgmajor as (select (current_setting('server_version_num')::int / 10000) as v),

dq(label, kind, unit, note, n) as (
  select v.label, v.kind, v.unit, v.note,
         (xpath('/row/n/text()', query_to_xml(case when v.ok then v.q else 'select null::bigint as n' end, false, true, '')))[1]::text
  from (values
    ('pending_review products without an image', 'warn', 'product(s)', null::text,
       exists (select 1 from act_cols where tbl = 'products' and col = 'status') and exists (select 1 from act_cols where tbl = 'product_images' and col = 'product_id'),
       'select count(*) as n from public.products p where p.status::text = ''pending_review'' and not exists (select 1 from public.product_images i where i.product_id = p.id)'),
    ('pending_review/active products without a category', 'warn', 'product(s)', null,
       exists (select 1 from act_cols where tbl = 'products' and col = 'category_id') and exists (select 1 from act_cols where tbl = 'products' and col = 'status'),
       'select count(*) as n from public.products p where p.status::text in (''pending_review'', ''active'') and p.category_id is null'),
    ('active products without an active priced variant', 'warn', 'product(s)', null,
       exists (select 1 from act_cols where tbl = 'product_variants' and col = 'is_active') and exists (select 1 from act_cols where tbl = 'product_variants' and col = 'price') and exists (select 1 from act_cols where tbl = 'products' and col = 'status'),
       'select count(*) as n from public.products p where p.status::text = ''active'' and not exists (select 1 from public.product_variants v where v.product_id = p.id and v.is_active and v.price > 0)'),
    ('seller image paths outside the owner folder', 'warn', 'image row(s)', null,
       exists (select 1 from act_cols where tbl = 'product_images' and col = 'storage_path') and exists (select 1 from act_cols where tbl = 'products' and col = 'seller_id'),
       'select count(*) as n from public.product_images i join public.products p on p.id = i.product_id where i.storage_path like ''sellers/%'' and i.storage_path not like ''sellers/'' || p.seller_id::text || ''/%'''),
    ('approved sellers whose owner is banned', 'warn', 'seller(s)', null,
       exists (select 1 from act_cols where tbl = 'profiles' and col = 'is_banned') and exists (select 1 from act_cols where tbl = 'sellers' and col = 'owner_id'),
       'select count(*) as n from public.sellers s join public.profiles p on p.id = s.owner_id where s.status::text = ''approved'' and p.is_banned'),
    ('unpaid/cancelled orders that have seller_orders', 'info', 'seller order(s)', ' (expected: hidden from sellers by migration 20261228)',
       exists (select 1 from act_cols where tbl = 'seller_orders' and col = 'order_id') and exists (select 1 from act_cols where tbl = 'orders' and col = 'status'),
       'select count(*) as n from public.seller_orders so join public.orders o on o.id = so.order_id where o.status::text in (''pending_payment'', ''cancelled'')'),
    ('privileged accounts (admin/super_admin/support_agent/logistics_manager)', 'info', 'profile(s)', ': confirm the list in the Auth dashboard (names are deliberately not printed)',
       exists (select 1 from act_cols where tbl = 'profiles' and col = 'role'),
       'select count(*) as n from public.profiles where role::text in (''admin'', ''super_admin'', ''support_agent'', ''logistics_manager'')'),
    ('total profiles', 'info', 'row(s)', null, exists (select 1 from act_tables where tbl = 'profiles'), 'select count(*) as n from public.profiles'),
    ('total sellers', 'info', 'row(s)', null, exists (select 1 from act_tables where tbl = 'sellers'), 'select count(*) as n from public.sellers'),
    ('total products', 'info', 'row(s)', null, exists (select 1 from act_tables where tbl = 'products'), 'select count(*) as n from public.products'),
    ('total orders', 'info', 'row(s)', null, exists (select 1 from act_tables where tbl = 'orders'), 'select count(*) as n from public.orders'),
    ('total seller_orders', 'info', 'row(s)', null, exists (select 1 from act_tables where tbl = 'seller_orders'), 'select count(*) as n from public.seller_orders')
  ) v(label, kind, unit, note, ok, q)),

-- ---------------------------------------------------------------- checks
res(sec, item, status, detail) as (
  -- 1. migration history (exact names recorded in public.app_migrations)
  select '01 migration_history', 'public.app_migrations table',
         case when to_regclass('public.app_migrations') is null then 'MISSING' else 'PASS' end, ''
  union all
  select '01 migration_history', e.name,
         case when e.records_itself and exists (select 1 from act_mig m where m.name = e.name) then 'PASS'
              when e.records_itself then 'MISSING'
              else 'MANUAL_CHECK' end,
         case when e.records_itself then 'recorded in app_migrations?' else 'this migration does not record itself: judge it by the object checks below' end
  from exp_migrations e where e.name is not null
  union all
  select '01 migration_history', m.name, 'UNEXPECTED', 'recorded in app_migrations but no such migration file in the repository'
  from act_mig m where m.name is not null and not exists (select 1 from exp_migrations e where e.name = m.name)
  union all
  select '01 migration_history', 'supabase_migrations.schema_migrations (applied via CLI/MCP)', 'MANUAL_CHECK',
         case when to_regclass('supabase_migrations.schema_migrations') is null then 'table not present'
              else 'latest version: ' || coalesce((xpath('/row/v/text()', query_to_xml('select max(version)::text as v from supabase_migrations.schema_migrations', false, true, '')))[1]::text, '?') end
  -- 2. tables and columns
  union all
  select '02 tables', e.tbl, case when exists (select 1 from act_tables t where t.tbl = e.tbl) then 'PASS' else 'MISSING' end, '' from exp_tables e where e.tbl is not null
  union all
  select '02 tables', t.tbl, 'UNEXPECTED', 'table exists in public but is not created by the repository' from act_tables t where not exists (select 1 from exp_tables e where e.tbl = t.tbl)
  union all
  select '03 columns', e.tbl || '.' || e.col,
         case when a.col is null then 'MISSING' when a.typ <> e.typ then 'FAIL' else 'PASS' end,
         case when a.col is null then '' when a.typ <> e.typ then 'expected ' || e.typ || ', actual ' || a.typ else '' end
  from exp_columns e left join act_cols a on a.tbl = e.tbl and a.col = e.col
  where e.tbl is not null and exists (select 1 from act_tables t where t.tbl = e.tbl)
  union all
  select '03 columns', a.tbl || '.' || a.col, 'UNEXPECTED', 'column not created by the repository (' || a.typ || ')'
  from act_cols a where exists (select 1 from exp_tables e where e.tbl = a.tbl) and not exists (select 1 from exp_columns e where e.tbl = a.tbl and e.col = a.col)
  -- 3. functions: exact signature, SECURITY DEFINER, pinned search_path, EXECUTE for anon / authenticated / PUBLIC
  union all
  select '04 functions', e.name || '(' || e.args || ')',
         case when a.name is null then 'MISSING'
              when a.secdef <> e.secdef or (a.secdef and a.sp !~ 'pg_temp$') or a.anon_x <> e.anon_x or a.auth_x <> e.auth_x or a.public_x <> e.public_x then 'FAIL'
              else 'PASS' end,
         case when a.name is null then '' else concat_ws('; ',
              case when a.secdef <> e.secdef then format('security_definer expected %s actual %s', e.secdef, a.secdef) end,
              case when a.secdef and a.sp !~ 'pg_temp$' then 'search_path not pinned to "..., pg_temp" (actual: ' || coalesce(nullif(a.sp, ''), 'unset') || ')' end,
              case when a.anon_x <> e.anon_x then format('anon EXECUTE expected %s actual %s', e.anon_x, a.anon_x) end,
              case when a.auth_x <> e.auth_x then format('authenticated EXECUTE expected %s actual %s', e.auth_x, a.auth_x) end,
              case when a.public_x <> e.public_x then format('PUBLIC EXECUTE expected %s actual %s', e.public_x, a.public_x) end) end
  from exp_functions e left join act_fn a on a.name = e.name and a.args = e.args where e.name is not null
  union all
  select '04 functions', a.name || '(' || a.args || ')', 'UNEXPECTED',
         format('function not created by the repository (security_definer=%s anon_exec=%s authenticated_exec=%s)', a.secdef, a.anon_x, a.auth_x)
  from act_fn a where not exists (select 1 from exp_functions e where e.name = a.name and e.args = a.args)
  -- 4. triggers
  union all
  select '05 triggers', e.tbl || '.' || e.name,
         case when a.name is null then 'MISSING' when (a.timing, a.events, a.lvl, a.fn, a.enabled) is distinct from (e.timing, e.events, e.lvl, e.fn, e.enabled) then 'FAIL' else 'PASS' end,
         case when a.name is null then '' when (a.timing, a.events, a.lvl, a.fn, a.enabled) is distinct from (e.timing, e.events, e.lvl, e.fn, e.enabled)
              then format('expected %s %s %s -> %s (enabled=%s); actual %s %s %s -> %s (enabled=%s)', e.timing, e.events, e.lvl, e.fn, e.enabled, a.timing, a.events, a.lvl, a.fn, a.enabled) else '' end
  from exp_triggers e left join act_trg a on a.tbl = e.tbl and a.name = e.name where e.tbl is not null
  union all
  select '05 triggers', a.tbl || '.' || a.name, 'UNEXPECTED', format('trigger not created by the repository (%s %s -> %s)', a.timing, a.events, a.fn)
  from act_trg a where not exists (select 1 from exp_triggers e where e.tbl = a.tbl and e.name = a.name)
  -- 5. RLS enablement and policy expressions
  union all
  select '06 rls_enabled', e.tbl,
         case when t.tbl is null then 'MISSING' when t.relrowsecurity <> e.rls or t.relforcerowsecurity <> e.forced then 'FAIL' else 'PASS' end,
         case when t.tbl is null then '' else format('rls expected %s actual %s; force expected %s actual %s', e.rls, t.relrowsecurity, e.forced, t.relforcerowsecurity) end
  from exp_rls e left join act_tables t on t.tbl = e.tbl where e.tbl is not null
  union all
  select '07 policies', e.tbl || '.' || e.name,
         case when a.name is null then 'MISSING'
              when (a.cmd, a.roles, a.permissive) is distinct from (e.cmd, e.roles, e.permissive) then 'FAIL'
              when (a.qual_md5, a.check_md5) is distinct from (e.qual_md5, e.check_md5) then case when (select v from pgmajor) = (select expected_pg_major from meta) then 'FAIL' else 'MANUAL_CHECK' end
              else 'PASS' end,
         case when a.name is null then ''
              when (a.cmd, a.roles, a.permissive) is distinct from (e.cmd, e.roles, e.permissive) then format('expected %s %s %s; actual %s %s %s', e.cmd, e.roles, e.permissive, a.cmd, a.roles, a.permissive)
              when (a.qual_md5, a.check_md5) is distinct from (e.qual_md5, e.check_md5) then 'USING/WITH CHECK expression differs from the repository (or Postgres major version differs). actual USING starts: ' || a.qual_head
              else '' end
  from exp_policies e left join act_pol a on a.tbl = e.tbl and a.name = e.name where e.tbl is not null
  union all
  select '07 policies', a.tbl || '.' || a.name, 'UNEXPECTED', format('policy not created by the repository (%s to %s)', a.cmd, a.roles)
  from act_pol a where not exists (select 1 from exp_policies e where e.tbl = a.tbl and e.name = a.name)
  -- 6. storage bucket configuration and policy expressions
  union all
  select '08 storage_buckets', e.id,
         case when b.id is null then 'MISSING' when (b.is_public, b.size_limit, b.mime) is distinct from (e.is_public, e.size_limit, e.mime) then 'FAIL' else 'PASS' end,
         case when b.id is null then '' else format('public expected %s actual %s; size_limit expected %s actual %s; mime expected %s actual %s', e.is_public, b.is_public, e.size_limit, b.size_limit, e.mime, b.mime) end
  from exp_buckets e left join act_buckets b on b.id = e.id where e.id is not null
  union all
  select '09 storage_policies', e.name,
         case when a.name is null then 'MISSING'
              when (a.cmd, a.roles) is distinct from (e.cmd, e.roles) then 'FAIL'
              when (a.qual_md5, a.check_md5) is distinct from (e.qual_md5, e.check_md5) then case when (select v from pgmajor) = (select expected_pg_major from meta) then 'FAIL' else 'MANUAL_CHECK' end
              else 'PASS' end,
         case when a.name is null then '' when (a.cmd, a.roles) is distinct from (e.cmd, e.roles) then format('expected %s %s; actual %s %s', e.cmd, e.roles, a.cmd, a.roles)
              when (a.qual_md5, a.check_md5) is distinct from (e.qual_md5, e.check_md5) then 'policy expression differs from the repository' else '' end
  from exp_storage_policies e left join act_spol a on a.name = e.name where e.name is not null
  union all
  select '09 storage_policies', a.name, 'UNEXPECTED', 'policy touching product-images/style-photos that the repository does not create (' || a.cmd || ' to ' || a.roles || ')'
  from act_spol a where a.ours and not exists (select 1 from exp_storage_policies e where e.name = a.name)
  -- 7. storefront_stock: definition, security_invoker, grants
  union all
  select '10 storefront_stock', 'security_invoker option',
         case when v.name is null then 'MISSING' when v.opts like '%security_invoker=true%' then 'PASS' else 'FAIL' end,
         case when v.name is null then 'view not found' else 'reloptions: ' || coalesce(nullif(v.opts, ''), '(none: runs with the OWNER privileges)') end
  from (select 1) x left join act_view v on v.name = 'storefront_stock'
  union all
  select '10 storefront_stock', 'view definition',
         case when v.name is null then 'MISSING' when v.def_md5 = e.def_md5 then 'PASS' when (select v from pgmajor) = (select expected_pg_major from meta) then 'FAIL' else 'MANUAL_CHECK' end,
         case when v.name is null then '' when v.def_md5 = e.def_md5 then '' else 'definition differs from the repository (or Postgres major version differs)' end
  from exp_view e left join act_view v on v.name = e.name where e.name = 'storefront_stock'
  -- 8. table-level grants for anon / authenticated, in both directions
  union all
  select '11 table_grants', e.tbl || ' -> ' || e.grantee,
         case when a.tbl is null then 'MISSING'
              when a.privs = e.privs then 'PASS'
              when string_to_array(e.privs, ',') <@ string_to_array(a.privs, ',') then 'UNEXPECTED'
              else 'FAIL' end,
         case when a.tbl is null then '' when a.privs = e.privs then '' else format('expected {%s} actual {%s}', e.privs, a.privs) end
  from exp_table_grants e left join act_tg a on a.tbl = e.tbl and a.grantee = e.grantee where e.tbl is not null
  union all
  select '12 column_grants', e.tbl || '.' || e.col || ' -> ' || e.grantee || ' ' || e.priv,
         case when exists (select 1 from act_cg a where (a.tbl, a.col, a.grantee, a.priv) = (e.tbl, e.col, e.grantee, e.priv)) then 'PASS' else 'MISSING' end, 'required column-level privilege'
  from exp_column_grants e where e.tbl is not null
  union all
  select '12 column_grants', a.tbl || '.' || a.col || ' -> ' || a.grantee || ' ' || a.priv, 'UNEXPECTED', 'column-level grant not created by the repository'
  from act_cg a where not exists (select 1 from exp_column_grants e where (e.tbl, e.col, e.grantee, e.priv) = (a.tbl, a.col, a.grantee, a.priv))
  -- 9. indexes and constraints (including critical foreign keys)
  union all
  select '13 indexes', e.tbl || '.' || e.name,
         case when a.name is null then 'MISSING' when a.def_md5 = e.def_md5 then 'PASS' when (select v from pgmajor) = (select expected_pg_major from meta) then 'FAIL' else 'MANUAL_CHECK' end, ''
  from exp_indexes e left join act_idx a on a.tbl = e.tbl and a.name = e.name where e.tbl is not null
  union all
  select '13 indexes', a.tbl || '.' || a.name, 'UNEXPECTED', 'index not created by the repository' from act_idx a where not exists (select 1 from exp_indexes e where e.tbl = a.tbl and e.name = a.name)
  union all
  select case e.typ when 'f' then '15 foreign_keys' else '14 constraints' end, e.tbl || '.' || e.name,
         case when a.name is null then 'MISSING' when a.typ <> e.typ or a.def_md5 <> e.def_md5 then case when (select v from pgmajor) = (select expected_pg_major from meta) then 'FAIL' else 'MANUAL_CHECK' end else 'PASS' end,
         case when a.name is not null and a.def_md5 <> e.def_md5 then 'constraint definition differs from the repository' else '' end
  from exp_constraints e left join act_con a on a.tbl = e.tbl and a.name = e.name where e.tbl is not null
  union all
  select '14 constraints', a.tbl || '.' || a.name, 'UNEXPECTED', 'constraint not created by the repository (type ' || a.typ || ')'
  from act_con a where not exists (select 1 from exp_constraints e where e.tbl = a.tbl and e.name = a.name)
  -- 10. data sanity (COUNTS ONLY, never row content). Each count is evaluated only when the columns it needs exist.
  union all
  select '16 data_sanity', d.label,
         case when d.n is null then 'MANUAL_CHECK' when d.kind = 'warn' then case when d.n::bigint = 0 then 'PASS' else 'WARNING' end else 'MANUAL_CHECK' end,
         case when d.n is null then 'not evaluated: a table/column it needs is missing (see the sections above)' else d.n || ' ' || d.unit || coalesce(d.note, '') end
  from dq d
  union all
  select '17 environment', 'postgres major version', case when (select v from pgmajor) = (select expected_pg_major from meta) then 'PASS' else 'MANUAL_CHECK' end,
         'live ' || (select v from pgmajor)::text || ', expectations generated on ' || (select expected_pg_major from meta)::text || ' (expression hashes are only comparable on the same major)'
)
select * from (
  select '00 summary' as sec, 'result counts' as item, 'INFO'::text as status,
         (select string_agg(s || '=' || n, '  ' order by s) from (select status as s, count(*) as n from res group by status) z) as detail, 0 as ord
  union all
  select sec, item, status, detail, case status when 'FAIL' then 1 when 'MISSING' then 2 when 'UNEXPECTED' then 3 when 'WARNING' then 4 when 'MANUAL_CHECK' then 5 else 6 end from res
) final
order by ord, sec, item;
