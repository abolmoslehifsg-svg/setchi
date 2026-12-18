# Supabase sync notes (2026-12-18)

Live project: `ymbkdwayywntbelgshcn`

## Applied to the live database

- `20261222_search_indexes`: partial indexes for active products, variants and approved sellers; optional `pg_trgm` title index.
- `20261223_admin_products`: admin product RPCs, `product_images.storage_path`, product image bucket and admin-only Storage policies. RPC grants were verified: `anon` cannot execute the admin RPCs; `authenticated` can execute them, with `_admin_guard()` enforcing the database admin role.
- `20261224_seed_builtin_categories`: six built-in categories used by the catalog and admin UI.

## Verified live state

- `product_images.storage_path` exists.
- Admin RPCs exist and are executable by `authenticated`, not `anon`.
- Six built-in categories are present.
- Database migration history includes versions 22, 23 and 24.

## Important caveats

- The `storefront_stock` view remains `SECURITY DEFINER` intentionally for now. Its query exposes only `variant_id`, `product_id`, and sellable `available` stock for active products from approved sellers. The underlying `inventory` and `sellers` tables do not grant anonymous SELECT, so converting the view to `security_invoker=true` without redesigning grants/RLS would break storefront stock reads. This needs a dedicated least-privilege review, not a blind toggle.
- Supabase Security Advisor still reports other SECURITY DEFINER functions and RLS performance warnings. Admin RPC warnings are expected to require guarded authorization; other functions need individual review before permissions are changed.
- The migration 23 SQL in the original ZIP and the SQL applied during this reconciliation are not byte-identical. Treat this ZIP as a reconciliation snapshot, not as a clean replayable migration bundle until the live migration SQL is pulled and normalized through Supabase CLI.
- The Cloudflare Pages runtime environment variables cannot be verified from Supabase database access. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` must be configured in Cloudflare Pages; never place a service-role key in browser-exposed `NEXT_PUBLIC_` variables.
- No production product, seller, or user data was seeded. Only category reference data was inserted.
