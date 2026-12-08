# SETCHI 2.0 — Marketplace (Model A)

## Commercial defaults (`src/lib/marketplace/config.ts`)

| Topic | MVP |
|--------|-----|
| Market | Iran (`IR`) |
| Shipping | Per seller |
| Commission | 15% fixed |
| Pricing | Seller |
| Seller onboarding | Invite + admin approve |
| Refunds | Seller + admin arbitration |

## Backend setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` then `supabase/rls.sql` in SQL Editor.
3. Fill `.env.local` from `.env.local.example`.
4. `npm install && npm run dev`

Without Supabase env, the static demo keeps working.

## Included

- Full core schema (profiles, sellers, products, variants, inventory, orders, seller_orders, payments, wardrobe…)
- RLS (seller isolation)
- Supabase browser client
- `splitCartBySeller` + `createMultiSellerOrder`
- Seller Center routes under `/seller/`

## Still needed for production commerce

- Payment gateway + server/edge callback verification
- Atomic inventory reservation (RPC)
- Full seller product CRUD UI + Storage uploads
- Admin approve sellers/products
- Wardrobe sync to `wardrobe_items`
