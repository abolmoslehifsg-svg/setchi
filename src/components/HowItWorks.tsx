"use client";

import { useEffect, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { GarmentTile, SAMPLE } from "@/components/home/Garments";
import { PhotoTile } from "@/components/home/Photos";
import { DEFAULT_SITE_CONTENT, loadSiteContent, SITE_CONTENT_UPDATED_EVENT, type SiteContent } from "@/lib/site-content";

/** Mini interface sketches, one per step (sample pieces, same in every language). */
function StepVisual({ index }: { index: number }) {
  if (index === 0) {
    return (
      <div className="grid grid-cols-3 gap-2" aria-hidden>
        <PhotoTile photo="tee-black" label="تی‌شرت" />
        <PhotoTile photo="pants-green" label="شلوار" />
        <div className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--field-border)] text-[var(--secondary)]">
          <span className="text-2xl leading-none">+</span><span className="text-[11px]">افزودن</span>
        </div>
      </div>
    );
  }
  if (index === 1) {
    return (
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" aria-hidden>
        <PhotoTile photo="tee-beige" />
        <span className="text-lg text-[var(--secondary)]">+</span>
        <PhotoTile photo="pants-green" />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-2" aria-hidden>
      <PhotoTile photo="tee-black" label="دارم" />
      <PhotoTile photo="pants-green" label="دارم" />
      <GarmentTile kind="jacket" color={SAMPLE.jacket} label="کمبود" dashed />
    </div>
  );
}

export function HowItWorks() {
  const [c, setC] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  useEffect(() => {
    const sync = () => setC(loadSiteContent());
    sync();
    window.addEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
    return () => window.removeEventListener(SITE_CONTENT_UPDATED_EVENT, sync);
  }, []);

  return (
    <section id="how-it-works" className="section-alt py-14 lg:py-20" aria-labelledby="how-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <p className="eyebrow mb-2">سه قدم</p>
            <h2 id="how-title" className="text-2xl font-bold tracking-tight sm:text-3xl">{c.stepsTitle}</h2>
            <p className="mt-3 text-[var(--secondary)]">{c.stepsSubtitle}</p>
          </div>
        </Reveal>
        <ol className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {c.steps.map((s, i) => (
            <li key={s.num} className="h-full [&>div]:h-full">
              <Reveal delay={i * 90}>
                <div className="step-card card flex h-full flex-col gap-4 p-5 sm:p-6">
                  <StepVisual index={i} />
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-sm font-bold text-[var(--primary-foreground)]">{s.num}</span>
                      <h3 className="text-lg font-semibold">{s.title}</h3>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--secondary)]">{s.desc}</p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-center text-xs text-[var(--secondary)]">تصاویر بالا نمونه‌ی نمایشی‌اند.</p>
      </div>
    </section>
  );
}
