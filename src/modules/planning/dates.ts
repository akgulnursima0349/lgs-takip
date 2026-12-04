// Tarih yardımcıları. Bütün tarihler "YYYY-MM-DD" metni olarak taşınır ve UTC gece yarısı üzerinden hesaplanır;
// böylece saat dilimi kaymaları gün hesabını bozmaz. "Bugün" Türkiye saatine göredir.

export type IsoDate = string;

const DAY = 86_400_000;

export function todayIstanbul(now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const toUtc = (d: IsoDate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUtc = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export function addDays(d: IsoDate, n: number): IsoDate {
  return fromUtc(toUtc(d) + n * DAY);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY);
}

/** ISO haftanın günü: 1 = Pazartesi … 7 = Pazar */
export function isoWeekday(d: IsoDate): number {
  const w = new Date(toUtc(d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function weekStart(d: IsoDate): IsoDate {
  return addDays(d, 1 - isoWeekday(d));
}

export function dateRange(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const DAY_NAMES = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const DAY_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

export const dayName = (d: IsoDate) => DAY_NAMES[isoWeekday(d) - 1]!;
export const dayShort = (d: IsoDate) => DAY_SHORT[isoWeekday(d) - 1]!;
export const weekdayName = (w: number) => DAY_NAMES[w - 1]!;

/** "13 Haziran" veya yıl farklıysa "13 Haziran 2027" */
export function formatDate(d: IsoDate, withYear = false): string {
  const s = `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;
  return withYear ? `${s} ${d.slice(0, 4)}` : s;
}
