> **فاز ۱۲:** مدیریت محصول ادمین اکنون فقط روی Supabase است. مهاجرت `20261223_admin_products.sql`، ساخت ادمین، Storage و تست دستی: `ADMIN_PRODUCTS.md`.

# راهنمای راه‌اندازی — SETCHI با Supabase (رایگان)

> وضعیت v7.5: این راهنما برای شروع سریع است. ترتیب دقیق مایگریشن‌ها، تنظیمات Auth (Redirect URLs/SMTP)، Storage و Edge Functionها فقط در `MIGRATION_GUIDE.md` و `docs/PAYMENT_INTEGRATION.md` تعریف شده‌اند. بخش‌های قدیمی‌تر پایین این فایل تاریخچه‌اند؛ اگر با راهنمای مایگریشن تفاوت داشتند، راهنمای مایگریشن معتبر است.

> «پنل ادمین موقت» و «سبد خرید با LocalStorage» در فهرست زیر مربوط به فاز ۲ بودند و دیگر در حالت Supabase صادق نیستند (سبد و ادمین از دیتابیس می‌آیند).

## چیزهایی که الان اضافه شده:

- صفحه ورود (`/auth/login`)
- صفحه ثبت‌نام (`/auth/register`)
- سبد خرید با LocalStorage (`/cart`)
- پنل ادمین موقت (`/admin`)
- ساختار آماده برای اتصال به Supabase

---

## قدم ۱: ساخت حساب رایگان Supabase

1. برو به: https://supabase.com
2. Sign up کن (با گیت‌هاب یا ایمیل)
3. یک پروژه جدید بساز (New Project)
4. منطقه (Region) را نزدیک انتخاب کن (مثلاً Singapore یا Frankfurt)
5. صبر کن تا پروژه آماده شود (۱–۲ دقیقه)

---

## قدم ۲: گرفتن کلیدهای API

1. داخل پروژه، از منوی چپ برو به **Project Settings** → **API**
2. این دو تا را کپی کن:
   - **Project URL**
   - **anon public** key

---

## قدم ۳: ساخت فایل محیط

در ریشه پروژه فایل `.env.local` بساز و این را داخلش بگذار:

```
NEXT_PUBLIC_SUPABASE_URL=آدرس_پروژه_تو
NEXT_PUBLIC_SUPABASE_ANON_KEY=کلید_anon_تو
```

---

## قدم ۴: ساخت جداول دیتابیس

1. در Supabase از منوی چپ برو به **SQL Editor**
2. فایل‌ها را دقیقاً به ترتیبی که در `MIGRATION_GUIDE.md` (بخش A — دیتابیس تازه) آمده Run کن: `schema.sql` ← `rls.sql` ← `commerce.sql` ← همهٔ فایل‌های `supabase/migrations/` به ترتیب نام (به‌جز `*.applied-live.sql`) تا `20261233`.
3. جداول ساخته می‌شوند

---

## قدم ۵: نصب پکیج‌ها و اجرا

```bash
npm install
npm run dev
```

---

## قدم ۶: ادمین شدن

1. یک بار از سایت ثبت‌نام کن
2. در Supabase برو به **Table Editor** → جدول `profiles`
3. ردیف مربوط به خودت را پیدا کن
4. فیلد `role` را به `admin` تغییر بده (فقط در SQL Editor / Table Editor؛ از مرورگر نمی‌شود نقش گرفت). توجه: پنل `/admin` هنوز نمایشی و فقط مرورگری است.

---

## وضعیت فعلی قابلیت‌ها:

| قابلیت              | وضعیت                          |
|---------------------|--------------------------------|
| ورود / ثبت‌نام      | Supabase Auth (فاز ۸؛ روی پروژهٔ واقعی آزمایش نشده) |
| سبد خرید            | کار می‌کند (LocalStorage)     |
| پنل ادمین           | نمایشی (بعد از اتصال کامل)    |
| Sold Out            | بعد از اتصال دیتابیس          |
| اضافه کردن محصول    | بعد از اتصال دیتابیس          |

---

اگر جایی گیر کردی بگو تا قدم به قدم کمکت کنم.


---

## فاز ۸: مسیر واقعی مشتری (Auth → کاتالوگ دیتابیس → سبد با variant → سفارش pending)

### حالت‌ها
- **env تنظیم‌شده** (`NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY`): حالت دیتابیس. ورود با ایمیل از Supabase Auth، محصولات فقط از دیتابیس، سفارش فقط با `create_order`. هیچ داده‌ٔ محلی (نمونه یا ادمین) با داده‌ٔ دیتابیس ترکیب نمی‌شود.
- **env تنظیم‌نشده**: حالت demo قبلی (حساب محلی، کاتالوگ نمونه، سفارش واتساپ/تلگرام).
- این متغیرها هنگام build داخل فایل‌ها گذاشته می‌شوند؛ بعد از تغییر دوباره build کن. هرگز `service_role` را در `NEXT_PUBLIC_*` یا `src/` نگذار.

### راه‌اندازی روی یک پروژهٔ Supabase (staging)
1. پروژه بساز، مایگریشن‌ها را مطابق `MIGRATION_GUIDE.md` اجرا کن.
2. Authentication → URL Configuration: **Site URL** و **Redirect URLs** را روی آدرس سایت بگذار (شامل `/setchi/auth/login/` اگر با basePath منتشر می‌کنی). بدون این، لینک تأیید ایمیل کار نمی‌کند.
3. Authentication → Providers → Email: اگر «Confirm email» روشن است، بعد از ثبت‌نام پیام «ایمیلت را تأیید کن» نمایش داده می‌شود و کاربر تا تأیید وارد نمی‌شود.
4. فروشنده: یک حساب واقعی بساز، فروشگاه را ثبت کن و در SQL Editor تأیید کن؛ سپس import نمونه را طبق `MIGRATION_GUIDE.md` §Sample catalog import اجرا کن (هیچ فروشندهٔ جعلی ساخته نمی‌شود).
5. `.env.local` را پر کن، `npm ci && npm run build`، و سایت را سرو کن.

### چک‌لیست آزمون دستی روی staging (هنوز انجام نشده)
- ثبت‌نام → (تأیید ایمیل) → ورود؛ `select role from profiles where id = ...` باید `customer` باشد.
- `/products/` محصولات import‌شده را با قیمت تومان نشان بدهد (`price` در DB ریال = تومان × ۱۰).
- انتخاب سایز/رنگ → سبد → `variantId` از نوع UUID (localStorage `setchi_cart`).
- ثبت سفارش آنلاین → کد `ST-…` و وضعیت «در انتظار پرداخت»؛ `select status, stock_state from orders` و `inventory.reserved` را ببین.
- همان درخواست با قطع شبکهٔ موقت تکرار شود: سفارش دوم ساخته نشود.
- محصول را در دیتابیس `inactive` کن: از کاتالوگ و سبد کنار برود.
- بدون ورود، دکمهٔ ثبت غیرفعال باشد.

### حساب‌های محلی قدیمی
حساب‌های ساخته‌شده در حالت demo فقط در localStorage هستند، حساب Supabase نیستند، رمزشان منتقل نمی‌شود و خودکار وارد نمی‌شوند. صفحهٔ ورود/ثبت‌نام این را توضیح می‌دهد؛ مشتری با ایمیل دوباره ثبت‌نام می‌کند و سبد مهمان حفظ می‌ماند.

### پرداخت
درگاه پرداخت وجود ندارد؛ سفارش در `pending_payment` می‌ماند و پس از مهلت آزاد می‌شود. هیچ‌جا پرداخت موفق نمایش داده نمی‌شود.


## فاز ۹ — اعتبارسنجی روی Supabase واقعی (راهنمای اجرا توسط خودِ شما)
این جلسه به هیچ پروژه‌ی Supabase دسترسی نداشت؛ پس هیچ‌کدام از موارد زیر اجرا نشده‌اند. **کلید/آدرس را در چت ننویسید**؛ فقط در `.env.local` خودتان بگذارید.

### پیش‌نیازها (تیک بزنید)
1. یک پروژه‌ی **staging جدا** (هرگز production) + یک پروژه‌ی دوم با داده‌ی قدیمی برای تست ارتقا.
2. نصب Supabase CLI و `supabase login` / `supabase link --project-ref <staging>`.
3. `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`، `NEXT_PUBLIC_SUPABASE_ANON_KEY`، `NEXT_PUBLIC_BASE_PATH=/setchi` (فقط anon key؛ `service_role` هرگز در front).
4. Auth → URL Configuration: Site URL و Redirect URL = `https://<دامنه>/setchi/auth/login/` (و `http://localhost:3000/setchi/auth/login/` برای تست محلی). Confirm email روشن.
5. Database → Extensions: `pg_cron` را فعال کنید (برای انقضای سفارش).
6. اجرای مهاجرت‌ها طبق `MIGRATION_GUIDE.md`؛ سپس `select name from public.app_migrations order by name;`.
7. ساخت یک فروشنده‌ی approved (SQL Editor) و اجرای `supabase/seed/sample_catalog.sql`.
8. ساخت سه کاربر: customer (ثبت‌نام عادی)، seller (کاربر + ردیف sellers)، admin (فقط با SQL: `update profiles set role='admin'`).

### سناریوهای دستی
- **Auth (۱۲ مورد):** ثبت‌نام؛ ساخت خودکار profile؛ نقش پیش‌فرض customer؛ ایمیل تأیید؛ بازگشت به `/setchi/auth/login/`؛ ورود با ایمیل تأییدشده؛ رد ورود تأییدنشده؛ خروج و پاک‌شدن session؛ انقضا؛ بازیابی بعد از refresh؛ چند تب؛ ساختن session جعلی در localStorage و رد شدن آن.
- **کاتالوگ (۱۲ مورد):** در `/products/` و DevTools → Network درخواست `products?select=…sellers!inner…` و `storefront_stock` را ببینید؛ محصول draft/غیرفعال/فروشنده‌ی تأییدنشده/واریانت غیرفعال نباید بیاید؛ قیمت IRR÷۱۰؛ UUID واریانت؛ کاتالوگ خالی. اگر شکل پاسخ `sellers` شیء نبود، `mapCatalogRows` را اصلاح کنید.
- **RLS با JWT واقعی:** با anon key و توکن هر نقش: `curl "$URL/rest/v1/inventory?select=quantity,reserved"` باید برای anon خطای permission و برای customer آرایه‌ی خالی بدهد؛ `storefront_stock` فقط `available`؛ seller فقط انبار خودش؛ admin همه؛ PATCH روی inventory/orders از customer رد شود.
- **pg_cron:** `select * from cron.job;` و `select * from cron.job_run_details order by start_time desc limit 5;` و جدول `job_runs`؛ یک سفارش منقضی دستی بسازید، job را اجرا کنید، رزرو یک‌بار آزاد شود و اجرای دوباره دوباره آزاد نکند.
- **Checkout (۱۵ مرحله):** ثبت‌نام → تأیید ایمیل → ورود → محصول واقعی → انتخاب سایز/رنگ → سبد → ورود/ثبت‌نام اگر لازم → آدرس → ثبت سفارش → وضعیت `pending_payment` (پرداخت انجام نشده) → رزرو موجودی کم‌شده → تکرار کلیک = یک سفارش → رد سفارش بیش از موجودی → refresh و پاک‌ماندن سبد فقط بعد از موفقیت.
- اگر `pg_cron` در پلن شما نبود: به‌جای آن یک Supabase Scheduled Edge Function که `select public.run_expire_pending_orders()` را فراخوانی کند (یا اجرای دستی دوره‌ای).


## فاز ۱۰ — استقرار روی Cloudflare Pages، ورود ادمین، فونت
- **Build:** `npm run build` ، خروجی `out`. برای دامنهٔ ریشه (`*.pages.dev` یا دامنهٔ خودتان) `NEXT_PUBLIC_BASE_PATH` را **خالی** بگذارید (پیش‌فرض همین است). برای GitHub Pages زیرمسیری: `/setchi` (در workflow تنظیم شده). حتماً `node scripts/verify-export.mjs out ""` را اجرا کنید (فونت‌ها را هم می‌سنجد).
- **متغیرهای محیطی:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL=https://<دامنه>` ؛ هرگز `service_role`.
- **Supabase → Auth → URL Configuration:** آدرس سایت و `https://<دامنه>/auth/login/` را اضافه کنید.
- **ورود ادمین (Supabase):** یک کاربر با ایمیل بسازید و در SQL Editor: `update public.profiles set role='admin' where id = '<uuid>';` سپس در `/admin/login/` با ایمیل و رمز وارد شوید. مهاجرت `20261220_search_products.sql` را هم اجرا کنید (جست‌وجو).
- **ورود ادمین (حالت نمایشی، بدون Supabase):** رمز مالک فقط در همان مرورگر و همان دامنه ذخیره می‌شود. در Console همان دامنه: `localStorage.setItem("setchi_owner_password_v1", JSON.stringify("رمز-قوی"))` سپس با نام کاربری مالک وارد شوید. روی دامنهٔ دیگر باید دوباره انجام شود. این مرز امنیتی نیست.
- **فونت:** فایل‌ها در `src/styles/fonts/` هستند و با build در `/_next/static/media/` منتشر می‌شوند؛ مسیر دستی ننویسید.

## فاز ۱۱ — خلاصهٔ راه‌اندازی و محدودیت‌ها

- **متغیرهای محیطی لازم در Cloudflare Pages:** `NODE_VERSION=22`، `NEXT_PUBLIC_BASE_PATH` (برای دامنهٔ ریشه خالی)، `NEXT_PUBLIC_SUPABASE_URL`، `NEXT_PUBLIC_SUPABASE_ANON_KEY`، `NEXT_PUBLIC_SITE_URL`. بدون دو متغیر Supabase سایت در حالت نمایشی است. `service_role` هرگز در front و `.env.local` هرگز commit نشود.
- **ترتیب SQL:** فایل `MIGRATION_GUIDE.md` (دیتابیس تازه: schema → rls → commerce → مایگریشن‌های ۲۰۲۶۱۲۱۵ و ۱۷ تا ۲۲).
- **ورود:** در حالت Supabase، مشتری و ادمین با Supabase Auth وارد می‌شوند و نقش از `profiles.role` می‌آید؛ در حالت نمایشی ورود فقط در همین مرورگر است و مرز امنیتی نیست.
- **داده‌های محلی:** علاقه‌مندی، کمد، ست‌ها، نظرها و همهٔ صفحه‌های مدیریتی (به‌جز ورود) فقط در مرورگر ذخیره می‌شوند. پشتیبان: ادمین → به‌روزرسانی‌ها (بازیابی کامل = حذف بخش‌های غایب در فایل؛ ادغام = فقط نوشتن بخش‌های موجود).
- **سفارش:** اگر پس از ثبت، وضعیت از سرور خوانده نشد، سبد حفظ می‌شود و کد سفارش نمایش داده می‌شود؛ ثبت دوباره همان سفارش را برمی‌گرداند. پیگیری با کد از صفحهٔ سبد (خالی).
- **جستجو:** تطبیق زیررشته‌ای با نرمال‌سازی فارسی/ارقام؛ تحمل غلط املایی یا جستجوی معنایی **وجود ندارد**. حداکثر عمق صفحه‌بندی ۴۸۰ نتیجه.
- **اجرا نشده:** هیچ‌کدام از آزمون‌ها روی Supabase واقعی اجرا نشده است (جزئیات: TEST_REPORT.md).

