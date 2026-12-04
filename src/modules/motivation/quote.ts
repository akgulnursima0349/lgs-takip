// Günün sözü: tarihe göre belirlenir, gün içinde değişmez, liste bitmeden tekrar etmez.
// Sınava 7 gün kala ve sonrasında yalnızca sakinleştirici ("calm") sözler gösterilir.
import { daysBetween, type IsoDate } from "../planning/dates";

export type Quote = { id: number; text: string; author: string | null; tag: "general" | "calm" };

const EPOCH: IsoDate = "2026-01-01";

// Tohumlu karıştırma (mulberry32): belirlenimli bir sıra
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const a = [...items];
  const r = rng(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function quoteOfDay(quotes: Quote[], today: IsoDate, examDate: IsoDate): Quote | null {
  const calmOnly = daysBetween(today, examDate) <= 7;
  const pool = quotes.filter((q) => (calmOnly ? q.tag === "calm" : true)).sort((a, b) => a.id - b.id);
  const list = pool.length > 0 ? pool : [...quotes].sort((a, b) => a.id - b.id);
  if (list.length === 0) return null;
  // Sabit bir karışık sıra döngüsel okunur: ardışık her `list.length` günde hiçbir söz tekrar etmez
  const day = Math.max(0, daysBetween(EPOCH, today));
  return shuffled(list, 2027)[day % list.length]!;
}
