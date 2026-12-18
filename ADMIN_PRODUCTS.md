# مدیریت محصول ادمین روی Supabase (فاز ۱۲)

> **وضعیت راستی‌آزمایی:** همه‌ی تست‌های این سند روی **شبیه‌ساز محلی** اجرا شده‌اند (PGlite = Postgres 17 WASM با نقش‌های `anon`/`authenticated` دست‌ساز و `auth.uid()` جعلی، و یک PG16 محلی). هیچ‌کدام روی پروژه‌ی واقعی Supabase اجرا نشده‌اند. PostgREST، GoTrue (JWT واقعی)، سرویس Storage و سیاست‌های Storage واقعی **تست نشده‌اند**. بخش «روال تست دستی» را روی پروژه‌ی واقعی انجام بده.

## معماری در یک نگاه
- فرانت فقط با کلید **anon** و نشست Supabase Auth کار می‌کند. هیچ محصولی در `localStorage` ذخیره یا خوانده نمی‌شود (`src/lib/admin-catalog.ts` حذف شد). اگر Supabase پیکربندی نباشد، صفحه‌ی محصولات یک پیام صریح نشان می‌دهد و **هیچ نوشتنی** انجام نمی‌شود.
- هر نوشتن = **یک** RPC از نوع `SECURITY DEFINER` که اول `profiles.role in ('admin','super_admin')` را در PostgreSQL بررسی می‌کند (`_admin_guard`): `admin_save_product` (محصول + واریانت + موجودی + تصاویر در یک تراکنش)، `admin_set_product_status`، `admin_delete_product`، `admin_bulk_price`، `admin_list_orphan_images`.
- نقش ادمین از `user_metadata`، localStorage یا دکمه‌های پنهان خوانده نمی‌شود. کاربر عادی/فروشنده: `admin access required`؛ بدون ورود: `permission denied` (EXECUTE برای `anon` بسته است).
- انتشار (`active`) فقط برای فروشنده‌ی **تأییدشده** و حداقل یک واریانت فعال با قیمت ≥ ۱۰ ریال (مضرب ۱۰ = تومان کامل). پیش‌فرض فرم «پیش‌نویس» است؛ هیچ چیز خودکار منتشر نمی‌شود. ویترین همان `fetchStorefrontCatalog` + RLS است (محصول `active` + فروشنده‌ی `approved`).
- حذف: محصولی که در `order_items` سابقه دارد **بایگانی** می‌شود (`inactive` + واریانت‌ها غیرفعال)؛ محصول بدون سابقه کاملاً حذف می‌شود؛ اگر رزرو پرداخت‌نشده دارد رد می‌شود. واریانتِ حذف‌شده از فرم نیز اگر سفارش دارد فقط غیرفعال می‌شود.
- تصاویر: آپلود به باکت `product-images` (مسیر `products/<productId>/<uuid>.jpg|png|webp`) **قبل** از RPC؛ اگر RPC شکست بخورد، فایل‌های همین درخواست پاک می‌شوند؛ اگر پاسخ نامعلوم باشد (قطع شبکه) فایل‌ها **نگه داشته** می‌شوند (شاید ذخیره commit شده باشد)؛ بعد از commit فایل‌هایی که RPC «removed_image_paths» اعلام کرده پاک می‌شوند. اگر پاک‌سازی شکست بخورد، UI هشدار می‌دهد و `select public.admin_list_orphan_images()` فایل‌های بی‌صاحب را فهرست می‌کند.
- ایدمپوتنسی: شناسه‌ی محصول جدید در کلاینت ساخته می‌شود؛ ارسال دوباره‌ی همان فرم همان ردیف را به‌روز می‌کند و کلیک دوباره‌ی همزمان رد می‌شود.

## مهاجرت (ترتیب دقیق)
1. پایگاه جدید: `schema.sql` → `rls.sql` → `commerce.sql` → مهاجرت‌ها به ترتیب تا `20261222` → **`20261223_admin_products.sql`**.
2. پایگاه موجود: فقط `supabase/migrations/20261223_admin_products.sql` را در SQL Editor اجرا کن (بازاجرا امن است). پیش‌نیاز: `20261221`.
3. بررسی: `select name from public.app_migrations order by name;` باید `20261223_admin_products` را داشته باشد.
4. بازگشت (دستی): `supabase/migrations_down/20261223_admin_products.down.sql` (توابع و سیاست‌های Storage را برمی‌دارد؛ ستون و باکت را نگه می‌دارد).

## ساخت کاربر ادمین
1. Supabase Dashboard → Authentication → Users → *Add user* (ایمیل + رمز قوی) یا ثبت‌نام عادی در سایت.
2. در SQL Editor (با نقش postgres، **هرگز از مرورگر**):
```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'admin@example.com');
```
3. کاربر یک بار خارج و وارد شود. نقش در هر RPC دوباره از جدول خوانده می‌شود (کش نمی‌شود)؛ برای عزل: `set role = 'customer'`.

## Storage
مهاجرت باکت `product-images` را می‌سازد: عمومی (فقط تصاویر کالا؛ داده‌ی خصوصی در آن نگذار)، حداکثر ۲ مگابایت، فقط `image/jpeg|png|webp`. سیاست‌ها روی `storage.objects`: `product_images_admin_select/insert/update/delete` — فقط `public.is_admin()`؛ درج فقط زیر `products/`. خواندن عمومی از طریق «public bucket» است (آدرس عمومی)، نوشتن/حذف فقط ادمین. اگر مهاجرت پیام NOTICE «storage schema missing» داد، باکت را دستی بساز (Dashboard → Storage → New bucket `product-images`, public, 2 MB, mime بالا) و بخش «Storage bucket» همان فایل را دوباره اجرا کن.

## متغیرهای Build در Cloudflare Pages
`NODE_VERSION=22`، `NEXT_PUBLIC_BASE_PATH` (برای دامنه‌ی ریشه خالی)، `NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co`، `NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>`، `NEXT_PUBLIC_SITE_URL=https://<دامنه>`. این‌ها هنگام build در فایل‌ها قرار می‌گیرند. `service_role` هرگز در متغیر یا کد فرانت نباشد (`grep -rl service_role out` باید خالی باشد).

## روال تست دستی روی پروژه‌ی واقعی (staging، نه production)
هر ردیف را روی Supabase واقعی انجام بده؛ تا انجام نشده، وضعیت «تأییدنشده» است.
1. مهاجرت‌ها را اعمال کن؛ `app_migrations` را ببین؛ باکت و ۴ سیاست Storage را در Dashboard ببین.
2. دو کاربر بساز: ادمین (ارتقا با SQL بالا) و مشتری عادی. یک فروشنده‌ی `approved` و یک `pending` بساز.
3. با مشتری، از کنسول مرورگر/REST: `POST /rest/v1/rpc/admin_save_product` و `insert` مستقیم روی `products` ← باید `admin access required` / `row-level security` بدهد. بدون توکن (فقط anon key) ← `permission denied`. آپلود مستقیم به باکت با توکن مشتری ← رد شود.
4. با ادمین در `/admin/products`: محصول پیش‌نویس با ۲ واریانت و ۱ عکس بساز ← در جدول‌های `products`, `product_variants`, `inventory`, `product_images`, `storage.objects` ببین؛ صفحه را refresh کن و در پنجره‌ی ناشناس ویترین را ببین (نباید دیده شود).
5. وضعیت را «منتشرشده» کن ← در پنجره‌ی ناشناس ظاهر شود. برای فروشنده‌ی `pending`: انتشار باید رد شود.
6. ویرایش: قیمت/موجودی/عکس را عوض کن؛ فایل قدیمی عکس از Storage پاک شده باشد. اینترنت را وسط ذخیره قطع کن ← پیام خطا، بدون «ذخیره شد».
7. با مشتری یک سفارش بده؛ حذف همان محصول ← «بایگانی شد» (نه حذف). حذف محصول بدون سفارش ← کامل حذف و فایل‌ها پاک.
8. `select public.admin_list_orphan_images();` ← خالی باشد. تخفیف گروهی را روی یک دسته امتحان کن و قیمت ویترین را ببین.
9. نقش ادمین را به `customer` برگردان؛ بدون logout دوباره RPC بزن ← رد شود.

## شبیه‌سازی‌شده در برابر واقعی
| مورد | وضعیت |
|---|---|
| منطق SQL، RLS، RPCها، تراکنش، رد دسترسی (PGlite/PG16) | اجرا شده (شبیه‌ساز) |
| داده‌لایه‌ی ادمین و ویترین (کد واقعی `admin-products-client.ts` و `catalog-client.ts`) روی PGlite با آداپتر جایگزین PostgREST | اجرا شده (شبیه‌ساز؛ سینتکس embed واقعی PostgREST تست نشده) |
| صفحه‌ی ادمین (jsdom با کلاینت جعلی) | اجرا شده (شبیه‌ساز) |
| PostgREST، Auth/JWT واقعی، Storage واقعی و سیاست‌هایش، CORS، Cloudflare | **اجرا نشده** — تست دستی بالا |
