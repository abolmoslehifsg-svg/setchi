# راهنمای کد (برای توسعه‌های بعدی)

## قواعد
- **ذخیره‌سازی**: همه‌چیز فقط از `src/lib/storage.ts` (`readJson/writeJson/readList/emit/subscribe`) رد می‌شود؛ مستقیم `localStorage` ننویس. `writeJson` در پر بودن حافظه `false` برمی‌گرداند — نتیجه را به کاربر نشان بده.
- **شناسه‌ها**: `newId(prefix)` از `src/lib/id.ts`.
- **لینک/تصویر قابل‌ویرایش** (CMS، تنظیمات سایت): حتماً با `safeHref` / `safeMediaSrc` (`src/lib/safe-url.ts`). HTML آزاد فقط با `<SafeHtml>`.
- **بودجه/باند قیمت**: فقط `src/lib/budget.ts`.
- **فشرده‌سازی عکس**: فقط `src/lib/image.ts`.
- **کلید جدید در localStorage**: ثابت را کنار ماژول خودش export کن و اگر داده مدیریتی است در `DATA_KEYS` (`src/lib/updates.ts`) اضافه کن تا در پشتیبان بیاید. داده حساس (حساب/رمز) را هرگز اضافه نکن.
- **رمزها**: `src/lib/auth/password.ts` (PBKDF2). احراز هویت سمت مرورگر مرز امنیتی نیست؛ برای امنیت واقعی از Supabase Auth + `supabase/rls.sql` استفاده کن.

## بررسی‌ها
`npm run typecheck` · `npm run lint` · `npm test` · `npm run build` (همین‌ها در CI اجرا می‌شوند). `noUnusedLocals` فعال است تا کد مرده جدید وارد نشود.

## دیتابیس
ترتیب اجرا: `supabase/schema.sql` ← `supabase/rls.sql` (قابل اجرای مجدد). ستون‌های خصوصی فروشنده (`phone`, `payout_info`, `legal_info`) فقط با `get_seller_private(sid)` خوانده می‌شوند.

## Data contracts (decided)
- **One shop per user**: `sellers.owner_id` is UNIQUE (`getMySeller` uses `.maybeSingle()`). Duplicate registration → Postgres 23505, shown as a Persian message by `registerSeller`.
- **Currency**: DB stores `IRR` only (check constraint). The UI shows تومان (1 تومان = 10 IRR); convert at the payment boundary.
- **sellers protected columns**: `status`, `commission_pct`, `owner_id` are guarded by the `sellers_guard_protected_columns` trigger (not by a self-referencing policy subquery).
- **Products without size/colour** (accessories) are orderable; cart lines use `NO_SIZE`/`NO_COLOR` placeholders from `src/lib/variants.ts`.
- **DB scripts**: `schema.sql` → `rls.sql` → `migrations/*.sql` in date order (existing DBs). RLS tests: `supabase/tests/rls.test.ts` (run by `npm test`).
