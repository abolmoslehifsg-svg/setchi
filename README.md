# SETCHI (ستچی) — v7.5

پلتفرم مارکت‌پلیس و استایل‌دهی مردانه (رابط فارسی/RTL): کاتالوگ چندفروشنده، کمد هوشمند، گالری استایل، مشاور استایل، سبد و سفارش، مرکز فروشنده، پنل ادمین. فرانت Next.js (export استاتیک) و بک‌اند Supabase (PostgreSQL + Auth + Storage + Edge Functions).

> **وضعیت راستی‌آزمایی:** تمام قابلیت‌ها در سطح «پیاده‌سازی و تست محلی» هستند (PGlite، تست‌های jsdom با کلاینت ساختگی، بیلد). **هیچ‌چیز روی Supabase واقعی یا Cloudflare واقعی اجرا یا تأیید نشده است.** جدول سه‌سطحی در `PRODUCTION_READINESS.md`. **درگاه پرداخت واقعی وصل نیست** (پرداخت نمی‌تواند موفق شود)، پرداخت وجه بازپرداخت و تسویهٔ فروشندگان پیاده‌سازی نشده است.

## استک
Next.js 15.5 (App Router، `output: export`) · React 19 · TypeScript (strict) · Tailwind 3 · Supabase (`@supabase/supabase-js`) · Vitest · PGlite (تست SQL) · Node ≥ 22.22.2 (`.nvmrc`).

## اجرا
```bash
nvm use            # Node >= 22.22.2
npm ci
cp .env.example .env.local   # مقادیر public را پر کن (فقط anon/publishable key)
npm run dev
```
بدون متغیرهای Supabase، سایت در حالت دموی محلی (برچسب‌دار) اجرا می‌شود؛ با آن‌ها در «حالت دیتابیس» اجرا می‌شود و هیچ داده تجاری به localStorage برنمی‌گردد.

## اسکریپت‌ها
`npm run typecheck` · `npm run lint` · `npm test` (شامل تست‌های SQL روی PGlite) · `npm run build` · `npm run build:production` (بدون Supabase معتبر شکست می‌خورد) · `node scripts/verify-export.mjs out <basePath>` · `node scripts/gen-drift-expectations.mjs --check`

## دیتابیس
ترتیب مایگریشن فقط در **`MIGRATION_GUIDE.md`** تعریف شده (دیتابیس تازه: `schema.sql` → `rls.sql` → `commerce.sql` → همهٔ `supabase/migrations/*` به ترتیب نام تا `20261233`). تنظیمات Auth/Storage/Edge Function در همان‌جا و `docs/PAYMENT_INTEGRATION.md`. runbook تولید: `PRODUCTION_SYNC.md`.

## استقرار
- **GitHub Pages:** `.github/workflows/deploy.yml` روی push به `main` اجرا می‌شود، با `NEXT_PUBLIC_BASE_PATH=/setchi` می‌سازد و در GitHub Pages منتشر می‌کند. تنظیمات لازم مخزن: **Variable** `NEXT_PUBLIC_SUPABASE_URL` و **Secret** `NEXT_PUBLIC_SUPABASE_ANON_KEY` (فقط anon/publishable)؛ Variableهای اختیاری `NEXT_PUBLIC_ORDER_TELEGRAM`/`NEXT_PUBLIC_ORDER_WHATSAPP`. نبودن آن دو، workflow را پیش از build شکست می‌دهد (عمدی).
- **Cloudflare Pages (`https://setchi.pages.dev`):** استقرار جداگانه و مستقل از workflow بالا؛ build command `npm run build:production`، output `out`، `NEXT_PUBLIC_BASE_PATH` خالی. چک‌لیست: `docs/CLOUDFLARE_DEPLOYMENT_CHECKLIST.md`. **هیچ استقرار Cloudflare در این کار انجام یا تأیید نشده است.**
- Edge Functionهای پرداخت جدا (Supabase) deploy می‌شوند، نه با Pages.

## ساختار
```
src/app/        مسیرها (storefront، account، auth، seller، admin)
src/components/ UI           src/context/ Cart / Favorites / Wardrobe
src/lib/        منطق و کلاینت‌های Supabase   src/data/ دادهٔ نمونهٔ دمو
supabase/       schema.sql · rls.sql · commerce.sql · migrations/ · migrations_down/ · functions/ (Edge) · reconcile/ · tests/
scripts/        بررسی‌های CI، drift، export   docs/ مستندات فنی
```

## امنیت
فقط کلید public (anon) در فرانت؛ هرگز `service_role`/`sb_secret_*` در `src`، `out` یا `NEXT_PUBLIC_*`. مسیر حرکت پول (`confirm_order_paid` و…) فقط برای service_role است و فقط Edge Functionها آن را صدا می‌زنند. جزئیات: `SECURITY_AUDIT.md`. نقش‌ها از `profiles.role` در دیتابیس می‌آیند؛ حالت دموی محلی مرز امنیتی نیست.

## مستندات کلیدی
`MIGRATION_GUIDE.md` · `PRODUCTION_SYNC.md` · `PRODUCTION_READINESS.md` · `REMAINING_ISSUES.md` · `BUG_REVIEW.md` · `TEST_REPORT.md` · `CHANGELOG.md` · `docs/ADMIN_SUPABASE_INTEGRATION_RESULTS.md` · `docs/PAYMENT_INTEGRATION.md`
