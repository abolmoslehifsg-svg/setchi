# SETCHI (ستچی)

پلتفرم استایل‌دهی مردانه — کمد هوشمند، گالری استایل، پیشنهاد ترکیب و مسیر سفارش.

## قابلیت‌های فعلی

- صفحه اصلی با مسیر کمد‌محور
- گالری استایل با فیلتر و چیپ‌های فعال
- کمد لباس (IndexedDB) و TodayStyle متصل به کمد
- کاتالوگ محصول، جزئیات، Try-on با انتخاب سایز/رنگ واقعی
- سبد خرید با ویرایش variant، Pending پایدار، upsert سفارش محلی
- احراز هویت کاربر/ادمین سمت کلاینت (موقت تا Supabase)
- CMS شبیه وردپرس (localStorage)
- اسکلت Seller Center و schema/RLS برای Marketplace

## استک

- Next.js 15 (App Router) · Static export برای GitHub Pages
- React 19 · TypeScript · Tailwind CSS 3
- Supabase client آماده؛ Auth واقعی پس از تنظیم env

## اجرا

```bash
npm install
npm run dev
```

Build استاتیک:

```bash
npm run build
```

## ساختار

```
src/app/           # مسیرها
src/components/    # UI
src/context/       # Cart / Favorites / Wardrobe
src/data/          # seed محصولات و استایل‌ها
src/lib/           # منطق، CMS، order، marketplace
src/modules/       # کمیسیون / سفارش / پرداخت (اسکلت)
supabase/          # schema.sql · rls.sql
```

## امنیت

- رمز ادمین در مخزن نیست؛ فقط localStorage محلی
- برای تولید: Supabase Auth + RLS الزامی است

## قدم بعدی

1. اتصال Supabase Auth و RLS
2. موجودی سطح variant (سایز × رنگ)
3. تکمیل Seller Center و سفارش چندفروشنده
