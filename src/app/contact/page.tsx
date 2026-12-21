import type { Metadata } from "next";
import { ContactMethods } from "@/components/ContactMethods";

export const metadata: Metadata = {
  title: "ارتباط با ما | SETCHI",
  description: "راه‌های ارتباط با ستچی برای پشتیبانی، پیشنهادها و همکاری‌های تجاری.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="max-w-2xl">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">GET IN TOUCH</p>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--foreground)] sm:text-4xl">ارتباط با ما</h1>
        <p className="mt-6 text-base leading-8 text-[var(--secondary)] sm:text-lg">
          در SETCHI معتقدیم ارتباط مؤثر، بخش مهمی از تجربه یک برند است. اگر سؤالی دارید، پیشنهادی برای بهتر شدن خدمات ما دارید یا به دنبال فرصتی برای همکاری هستید، از راه‌های ارتباطی زیر با ما در تماس باشید.
        </p>
      </div>

      <ContactMethods />

      <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--muted)]/40 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[var(--foreground)]">همکاری با SETCHI</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--secondary)]">
          برای پیشنهادهای همکاری، معرفی برندها و فروشگاه‌ها یا طرح ایده‌های تجاری، از طریق ایمیل یا تلگرام با ما در ارتباط باشید. لطفاً موضوع پیام‌تان را در ابتدای متن مشخص کنید تا سریع‌تر راهنمایی شوید.
        </p>
      </div>
    </div>
  );
}
