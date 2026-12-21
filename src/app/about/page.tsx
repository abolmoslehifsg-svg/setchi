import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "درباره ستچی | SETCHI",
  description:
    "ستچی مسیر شناخت استایل شخصی و انتخاب پوشاک مردانه را ساده‌تر، منسجم‌تر و هوشمندانه‌تر می‌کند.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
        ABOUT
      </p>
      <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">
        درباره ستچی
      </h1>

      <p className="mt-6 text-lg font-semibold leading-8 text-[var(--foreground)] sm:text-xl">
        استایل، انتخابی شخصی است.
      </p>

      <div className="mt-6 space-y-5 text-base leading-8 text-[var(--secondary)] sm:text-lg">
        <p>
          SETCHI با یک ایده شکل گرفت: پیدا کردن استایل مناسب نباید به جست‌وجوی بی‌پایان میان
          فروشگاه‌ها، ترندها و پیشنهادهای پراکنده تبدیل شود. هر فرد سلیقه، نیاز و سبک زندگی خودش را
          دارد؛ پس انتخاب لباس هم باید از همین نقطه شروع شود.
        </p>
        <p>
          ما در ستچی می‌خواهیم مسیر شناخت استایل شخصی و انتخاب پوشاک را ساده‌تر، منسجم‌تر و
          هوشمندانه‌تر کنیم؛ از الهام گرفتن و ساختن ترکیب‌های تازه تا پیدا کردن لباس‌هایی که با سلیقه و
          نیاز فرد هماهنگ‌اند.
        </p>
      </div>

      <div className="mt-12 space-y-10">
        <section>
          <h2 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            ستچی چه کاری انجام می‌دهد؟
          </h2>
          <div className="mt-4 space-y-4 text-base leading-8 text-[var(--secondary)]">
            <p>
              ستچی در حال ساخت تجربه‌ای یکپارچه برای کشف و انتخاب استایل مردانه است. ابزارهای پیشنهاد
              استایل، ترکیب‌های پوششی و کمد هوشمند، بخش‌هایی از این مسیرند؛ ابزارهایی که کمک می‌کنند
              انتخاب‌ها هدفمندتر باشند و از لباس‌هایی که در اختیار دارید استفاده بهتری کنید.
            </p>
            <p>
              در کنار این تجربه، چشم‌انداز ما فراهم‌کردن مسیری ساده‌تر برای کشف و انتخاب پوشاک است؛
              مسیری که قرار نیست فقط به دنبال‌کردن ترندها محدود شود.
            </p>
          </div>
        </section>

        <section>
          <h2 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            نگاه ما به استایل
          </h2>
          <div className="mt-4 space-y-4 text-base leading-8 text-[var(--secondary)]">
            <p>
              از نظر ما، استایل شخصی از تقلید صرف از دیگران یا دنبال‌کردن بی‌وقفه مد روز به دست
              نمی‌آید. استایل زمانی معنا پیدا می‌کند که انتخاب‌ها با سلیقه، موقعیت و سبک زندگی خود فرد
              هماهنگ باشند.
            </p>
            <p>
              به همین دلیل، ستچی به یک سبک یا گروه خاص از پوشاک محدود نمی‌شود. از لباس‌های روزمره و
              کژوال تا استایل‌های رسمی‌تر، هدف ما کمک به انتخاب آگاهانه‌تر و ساختن ترکیب‌هایی است که
              واقعاً برای فرد معنا دارند.
            </p>
          </div>
        </section>

        <section>
          <h2 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            چشم‌انداز ما
          </h2>
          <div className="mt-4 space-y-4 text-base leading-8 text-[var(--secondary)]">
            <p>
              می‌خواهیم SETCHI به مقصدی قابل‌اعتماد برای کشف استایل و انتخاب پوشاک مردانه تبدیل شود؛
              جایی که الهام گرفتن، شناخت سلیقه و خرید، به‌جای تجربه‌هایی جدا و پراکنده، بخش‌هایی از یک
              مسیر منسجم باشند.
            </p>
            <p>
              ستچی هنوز در حال رشد است و این مسیر را با تمرکز بر تجربه بهتر، انتخاب دقیق‌تر و ساختن
              اعتماد ادامه می‌دهد.
            </p>
          </div>
        </section>
      </div>

      <p className="mt-12 text-lg font-semibold text-[var(--foreground)]">
        استایل خودت را پیدا کن.
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link
          href="/style-assistant/"
          className="rounded-full bg-[var(--foreground)] px-7 py-3 text-center text-sm font-medium text-[var(--background)] transition-colors hover:bg-[var(--accent)]"
        >
          شروع با دستیار استایل
        </Link>
        <Link
          href="/contact/"
          className="rounded-full border border-[var(--border)] px-7 py-3 text-center text-sm font-medium transition-colors hover:bg-[var(--muted)]"
        >
          ارتباط با ما
        </Link>
      </div>
    </div>
  );
}
