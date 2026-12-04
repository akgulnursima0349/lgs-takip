// Hedef liseye yaklaşım (pedagojik ilke P9: dürüst gösterge).
// Deneme puanı LGS puanı değildir; bu yüzden tek bir yüzde veya olasılık üretilmez.
// Konum = son üç denemenin puan ortalaması; yön = son üç denemenin doğrusal eğilimi.

export type ScorePoint = { date: string; score: number | null };

export type Trend = "up" | "flat" | "down";

export type Approach =
  | { kind: "no_exams" }
  | { kind: "no_score"; count: number }
  | { kind: "position"; position: number; count: number; trend: Trend | null; gap: number | null; band: "above" | "near" | "on_way" | null };

const r1 = (v: number) => Math.round(v * 10) / 10;

/** En küçük kareler eğimi (puan / deneme) */
export function slope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  values.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) ** 2; });
  return den === 0 ? 0 : num / den;
}

export const NEAR_GAP = 15;
export const FLAT_SLOPE = 2;

export function approach(exams: ScorePoint[], baseScore: number | null): Approach {
  if (exams.length === 0) return { kind: "no_exams" };
  const scored = [...exams].filter((e) => e.score !== null).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (scored.length === 0) return { kind: "no_score", count: exams.length };
  const last3 = scored.slice(-3).map((e) => e.score!);
  const position = r1(last3.reduce((a, b) => a + b, 0) / last3.length);
  let trend: Trend | null = null;
  if (last3.length >= 2) {
    const s = slope(last3);
    trend = Math.abs(s) < FLAT_SLOPE ? "flat" : s > 0 ? "up" : "down";
  }
  if (baseScore === null) return { kind: "position", position, count: scored.length, trend, gap: null, band: null };
  const gap = r1(baseScore - position);
  const band = gap <= 0 ? "above" : gap <= NEAR_GAP ? "near" : "on_way";
  return { kind: "position", position, count: scored.length, trend, gap, band };
}

/** numbers: false iken puan ve fark yazılmaz (öğrenciye puan gösterilmiyorsa, P1) */
export function approachSentence(a: Approach, baseScore: number | null, numbers = true): string {
  switch (a.kind) {
    case "no_exams":
      return "İlk denemen yüklendiğinde yolculuğun burada başlayacak.";
    case "no_score":
      return "Denemelerinde puan bilgisi yok; ilerlemeni netlerinden takip ediyoruz.";
    case "position": {
      const basis = a.count >= 3 ? "Son üç denemende" : a.count === 2 ? "Son iki denemende" : "İlk denemende";
      const pos = numbers ? `${basis} ortalaman ${a.position.toLocaleString("tr-TR")} puan. ` : "";
      if (a.band === null || baseScore === null) return `${pos}Hedef lisenin geçen yılki taban puanını eklersen yolculuğunu burada görebilirsin.`;
      if (a.band === "above") return numbers ? `${pos}Bu, hedefinin geçen yılki taban puanının üzerinde.` : "Denemelerin hedefinin geçen yılki taban puanının üzerinde. Böyle devam!";
      if (a.band === "near") return `${pos}Hedefine çok yakınsın.`;
      return numbers ? `${pos}Hedefine doğru yoldasın; aradaki fark yaklaşık ${Math.round(a.gap!)} puan.` : "Hedefine doğru yoldasın. Her tamamlanan görev ağacını büyütüyor.";
    }
  }
}

/** Denemedeki genel sıralamadan yaklaşık yüzdelik (yalnızca bilgi amaçlı) */
export function approxPercentile(rank: number | null, participants: number | null): number | null {
  if (!rank || !participants || participants <= 0) return null;
  return Math.round((rank / participants) * 1000) / 10;
}
