import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@/styles/font-vazirmatn.css";
import "@/styles/font-vazirmatn-offline.css";
import "@/styles/font-fraunces.css";
import { Header } from "@/components/Header";
import { AdminBar } from "@/components/cms/AdminBar";
import { Footer } from "@/components/Footer";
import { SeasonalTheme } from "@/components/SeasonalTheme";
import { VisitTracker } from "@/components/VisitTracker";
import { SiteThemeApplier } from "@/components/SiteThemeApplier";
import { VazirmatnOffline } from "@/components/VazirmatnOffline";
import { CartProvider } from "@/context/CartContext";
import { FavoritesProvider } from "@/context/FavoritesContext";
import { WardrobeProvider } from "@/context/WardrobeContext";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  "https://abolmoslehifsg-svg.github.io/setchi";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "SETCHI | ستچی — استایلت رو پیدا کن",
    template: "%s | ستچی",
  },
  description:
    "پلتفرم استایل‌دهی مردانه و کمد هوشمند. با لباس‌هایی که داری، استایل بهتر بساز.",
  applicationName: "SETCHI",
  openGraph: {
    type: "website",
    locale: "fa_IR",
    url: siteUrl,
    siteName: "SETCHI",
    title: "SETCHI | ستچی — استایلت رو پیدا کن",
    description:
      "پلتفرم استایل‌دهی مردانه و کمد هوشمند. با لباس‌هایی که داری، استایل بهتر بساز.",
  },
  twitter: {
    card: "summary_large_image",
    title: "SETCHI | ستچی",
    description: "استایل مردانه، کمد هوشمند، پیشنهاد استایل.",
  },
  robots: { index: true, follow: true },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = {
  themeColor: "#172B2A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className="h-full">
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-2 focus:z-[100] focus:rounded-full focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-[var(--primary-foreground)]"
        >
          پرش به محتوا
        </a>
        <CartProvider>
          <FavoritesProvider>
            <WardrobeProvider>
              <VazirmatnOffline />
              <SeasonalTheme />
              <SiteThemeApplier />
              <VisitTracker />
              <AdminBar />
              <Header />
              <main id="main-content" className="flex-1">
                {children}
              </main>
              <Footer />
            </WardrobeProvider>
          </FavoritesProvider>
        </CartProvider>
      </body>
    </html>
  );
}
