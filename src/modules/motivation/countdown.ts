// Sınav sayacı (Türkiye saatine göre gün).
import { daysBetween, type IsoDate } from "../planning/dates";

export type Countdown =
  | { kind: "before"; days: number; progress: number }
  | { kind: "today" }
  | { kind: "after" };

/** progress: eğitim yılı başından sınava kadar geçen sürenin oranı (0–1) */
export function countdown(today: IsoDate, examDate: IsoDate, schoolYearStart: IsoDate): Countdown {
  const days = daysBetween(today, examDate);
  if (days < 0) return { kind: "after" };
  if (days === 0) return { kind: "today" };
  const total = daysBetween(schoolYearStart, examDate);
  const progress = total > 0 ? Math.min(1, Math.max(0, daysBetween(schoolYearStart, today) / total)) : 0;
  return { kind: "before", days, progress };
}
