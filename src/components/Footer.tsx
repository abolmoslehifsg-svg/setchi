"use client";

import { safeHref } from "@/lib/safe-url";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  DEFAULT_SITE_CONTENT,
  loadSiteContent,
  SITE_CONTENT_UPDATED_EVENT,
  type SiteContent,
} from "@/lib/site-content";
import { CMS_UPDATED, getMenuByLocation } from "@/lib/cms/storage";

type NavItem = { href: string; label: string };

const FALLBACK_EXPLORE: NavItem[] = [
  { href: "/outfits/", label: "استایل‌ها" },
  { href: "/style-assistant/", label: "دستیار استایل" },
  { href: "/wardrobe/", label: "کمد من" },
  { href: "/products/", label: "محصولات" },
];

export function Footer() {
  const pathname = usePathname();
  const [c, setC] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [footerNav, setFooterNav] = useState<NavItem[]>([]);
  const [exploreNav, setExploreNav] = useState<NavItem[]>(FALLBACK_EXPLORE);

  useEffect(() => {
    const sync = () => {
      setC(loadSiteContent());
      try {
        const footer = getMenuByLocation("footer");
        if (footer?.items?.length) {
          setFooterNav(
            footer.items
              .slice()
              .sort((a, b) => a.order - b.order)
              .map((it) => ({ href: it.href, label: it.label }))
          );
        }
        const header = getMenuByLocation("header");
        if (header?.items?.length) {
          setExploreNav(
            header.items
              .slice()
              .sort((a, b) => a.order - b.order)
              .filter((it) => it.href !== "/" && it.href !== "/#")
              .map((it) => ({ href: it.href, label: it.label }))
          );
        }
      } catch {
        /* keep fallbacks */
      }
    };
    sync();
    window.addEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    window.addEventListener(CMS_UPDATED, sync);
    return () => {
      window.removeEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
      window.removeEventListener(CMS_UPDATED, sync);
    };
  }, []);

  if (pathname?.includes("/admin")) return null;

  const siteLinks = footerNav.length
    ? footerNav
    : [
        { href: "/about/", label: "درباره" },
        { href: "/contact/", label: "ارتباط با ما" },
      ];

  return (
    <footer className="site-footer mt-auto bg-[var(--primary)] text-[var(--primary-foreground)]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 lg:gap-12">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="footer-brand inline-flex items-center gap-2">
              <BrandLogo variant="mark-light" decorative height={36} />
              <span className="brand-mark text-2xl font-bold tracking-tight">{c.brandName}</span>
            </Link>
            <p className="mt-3 text-sm text-white/60 leading-relaxed">{c.footerBlurb}</p>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white/40 mb-4">
              کاوش
            </h4>
            <ul className="space-y-3 text-sm">
              {exploreNav.map((item) => (
                <li key={item.href + item.label}>
                  <Link href={safeHref(item.href)} className="text-white/80 hover:text-white">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white/40 mb-4">
              سایت
            </h4>
            <ul className="space-y-3 text-sm">
              {siteLinks.map((item) => (
                <li key={item.href + item.label}>
                  <Link href={safeHref(item.href)} className="text-white/80 hover:text-white">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white/40 mb-4">
              ارتباط
            </h4>
            <ul className="space-y-3 text-sm">
              {c.telegramUrl && (
                <li>
                  <a
                    href={safeHref(c.telegramUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white/80 hover:text-white"
                  >
                    {c.telegramLabel || "تلگرام"}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-white/10 flex flex-col sm:flex-row justify-between gap-4 text-xs text-white/40">
          <p>
            © {new Date().getFullYear()} {c.brandNameFa || c.brandName}
          </p>
          <p>{c.footerTagline}</p>
        </div>
      </div>
    </footer>
  );
}
