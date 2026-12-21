import Image from "@/components/SafeImage";
import { safeMediaSrc } from "@/lib/safe-url";
import { alignClass, CONTAINER, items, SafeLink, str } from "./shared";

type P = { props: Record<string, unknown> };
const Img = ({ src, alt, sizes, className }: { src: string; alt: string; sizes: string; className?: string }) => {
  const s = safeMediaSrc(src);
  return s ? <Image src={s} alt={alt} fill sizes={sizes} className={className ?? "object-cover"} /> : null;
};
const Heading = ({ title, subtitle, center }: { title: string; subtitle?: string; center?: boolean }) =>
  title || subtitle ? (
    <div className={`mb-10 ${center ? "text-center" : ""}`}>
      {title && <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h2>}
      {subtitle && <p className="mt-2 opacity-80 whitespace-pre-line">{subtitle}</p>}
    </div>
  ) : null;

export function Hero({ props }: P) {
  const centered = props.variant === "centered";
  const image = safeMediaSrc(str(props.image));
  return (
    <div className={`${CONTAINER} py-14 lg:py-20 grid gap-10 items-center ${centered || !image ? "" : "lg:grid-cols-2"}`}>
      <div className={`flex flex-col gap-5 ${alignClass(centered ? "center" : props.align)}`}>
        <h1 className="text-4xl sm:text-5xl font-bold leading-[1.25] tracking-tight">{str(props.title)}</h1>
        {str(props.subtitle) && <p className="text-lg leading-relaxed opacity-80 whitespace-pre-line">{str(props.subtitle)}</p>}
        {str(props.ctaLabel) && <SafeLink href={str(props.ctaHref)} className="btn btn-primary mt-2 inline-flex px-7 py-3">{str(props.ctaLabel)}</SafeLink>}
      </div>
      {image && (
        <div className={`relative aspect-[4/5] overflow-hidden rounded-2xl bg-[var(--muted)] ${centered ? "mx-auto w-full max-w-md" : ""}`}>
          <Img src={image} alt={str(props.title)} sizes="(max-width: 1024px) 100vw, 50vw" />
        </div>
      )}
    </div>
  );
}

export function RichText({ props }: P) {
  return (
    <div className={`${CONTAINER} py-14 lg:py-20`}>
      <div className={`mx-auto max-w-3xl ${props.align === "center" ? "text-center" : ""}`}>
        {str(props.title) && <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mb-5">{str(props.title)}</h2>}
        {str(props.body) && <p className="leading-loose whitespace-pre-line">{str(props.body)}</p>}
      </div>
    </div>
  );
}

export function ImageText({ props }: P) {
  const image = safeMediaSrc(str(props.image));
  return (
    <div className={`${CONTAINER} py-14 lg:py-24 grid items-center gap-12 ${image ? "lg:grid-cols-2" : ""}`}>
      {image && (
        <div className={`relative aspect-[4/5] overflow-hidden rounded-2xl bg-[var(--muted)] ${props.imageSide === "end" ? "lg:order-2" : ""}`}>
          <Img src={image} alt={str(props.title)} sizes="(max-width: 1024px) 100vw, 50vw" />
        </div>
      )}
      <div>
        {str(props.eyebrow) && <p className="eyebrow mb-3">{str(props.eyebrow)}</p>}
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">{str(props.title)}</h2>
        {str(props.body) && <p className="mt-6 text-lg leading-relaxed opacity-80 whitespace-pre-line">{str(props.body)}</p>}
        {str(props.ctaLabel) && <SafeLink href={str(props.ctaHref)} className="btn btn-outline mt-8 inline-flex px-7 py-3">{str(props.ctaLabel)}</SafeLink>}
      </div>
    </div>
  );
}

export function Steps({ props }: P) {
  const list = items(props.items);
  return (
    <div className={`${CONTAINER} py-14 lg:py-20`}>
      <Heading title={str(props.title)} subtitle={str(props.subtitle)} />
      <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {list.map((it, i) => (
          <li key={i} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--foreground)]">
            <span className="text-sm font-semibold opacity-60">{i + 1}</span>
            <h3 className="mt-1 text-lg font-semibold">{str(it.title)}</h3>
            {str(it.desc) && <p className="mt-2 text-sm opacity-80 whitespace-pre-line">{str(it.desc)}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

const COLS: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };
export function CategoryGrid({ props }: P) {
  const list = items(props.items);
  const cols = COLS[Number(props.columns)] ?? COLS[4];
  return (
    <div className={`${CONTAINER} py-14 lg:py-20`}>
      <Heading title={str(props.title)} subtitle={str(props.subtitle)} />
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${cols} gap-5`}>
        {list.map((it, i) => (
          <SafeLink key={i} href={str(it.href)} className="group relative block aspect-[4/5] overflow-hidden rounded-2xl hover-lift">
            <Img src={str(it.image)} alt={str(it.title)} sizes="(max-width: 640px) 100vw, 25vw" className="object-cover transition-transform duration-700 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white">
              <h3 className="text-lg font-semibold">{str(it.title)}</h3>
              {str(it.desc) && <p className="mt-0.5 text-sm text-white/70">{str(it.desc)}</p>}
            </div>
          </SafeLink>
        ))}
      </div>
    </div>
  );
}

export function CtaBanner({ props }: P) {
  return (
    <div className={`${CONTAINER} py-14 lg:py-16`}>
      <div className={`flex flex-col gap-4 ${alignClass(props.align)}`}>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{str(props.title)}</h2>
        {str(props.body) && <p className="max-w-2xl opacity-90 whitespace-pre-line">{str(props.body)}</p>}
        {str(props.ctaLabel) && <SafeLink href={str(props.ctaHref)} className="btn btn-outline mt-2 inline-flex px-7 py-3">{str(props.ctaLabel)}</SafeLink>}
      </div>
    </div>
  );
}
