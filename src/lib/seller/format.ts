import { IRR_PER_TOMAN } from "@/lib/money";

const nf = new Intl.NumberFormat("fa-IR");
/** IRR (database unit) -> "۱٬۲۰۰ تومان". Rial amounts that are not whole toman are rounded DOWN for display only. */
export const irrLabel = (irr: number | null | undefined) => (irr === null || irr === undefined ? "—" : `${nf.format(Math.floor(irr / IRR_PER_TOMAN))} تومان`);
export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : nf.format(n));
export const dateFa = (iso: string) => {
  try { return new Date(iso).toLocaleDateString("fa-IR", { year: "numeric", month: "short", day: "numeric" }); } catch { return iso; }
};
