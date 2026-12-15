/** تشخیص فصل بر اساس ماه میلادی (تقریبی برای ایران) */
export type Season = "spring" | "summer" | "autumn" | "winter";

export function currentSeason(d = new Date()): Season {
  const m = d.getMonth() + 1;
  if (m >= 3 && m <= 5) return "spring";
  if (m >= 6 && m <= 8) return "summer";
  if (m >= 9 && m <= 11) return "autumn";
  return "winter";
}
