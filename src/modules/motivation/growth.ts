// Büyüyen ağaç. İki ayrı kaynak, iki ayrı anlam:
//  - Gövde, dallar ve yapraklar EMEKLE büyür: tamamlanan görevler, öğrenilen yanlış sorular, haftalık notlar.
//    Bu sayılar yalnızca artar, ağaç hiç küçülmez.
//  - Çiçekler deneme puanı hedefe yaklaştıkça açar. Ulaşılan en yüksek seviye korunur:
//    kötü bir denemeden sonra çiçek solmaz, yalnızca yenisi açmaz.

export type Effort = { doneTasks: number; learnedQuestions: number; reflections: number };

export const POINTS = { task: 1, question: 2, reflection: 3 } as const;
export const FULL_TREE_POINTS = 300;
export const MAX_FLOWERS = 8;

export function effortPoints(e: Effort): number {
  return e.doneTasks * POINTS.task + e.learnedQuestions * POINTS.question + e.reflections * POINTS.reflection;
}

/** 0–1 arası büyüme; başta hızlı, sonra yavaşlar (karekök) */
export function growth(points: number): number {
  if (points <= 0) return 0;
  return Math.min(1, Math.sqrt(points / FULL_TREE_POINTS));
}

export type ScoredExam = { date: string; score: number | null };

/**
 * Hedefe yaklaşma oranı (0–1), her deneme anında son üç denemenin ortalamasıyla hesaplanır ve
 * zaman içindeki EN YÜKSEK değer alınır; böylece çiçekler solmaz.
 * Başlangıç noktası ilk denemedir; hedef, ana hedef lisenin geçen yılki taban puanıdır.
 */
export function bloom(exams: ScoredExam[], baseScore: number | null): number {
  if (baseScore === null) return 0;
  const scored = exams.filter((e) => e.score !== null).sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => e.score!);
  if (scored.length === 0) return 0;
  const start = scored[0]!;
  let best = 0;
  for (let i = 0; i < scored.length; i++) {
    const window = scored.slice(Math.max(0, i - 2), i + 1);
    const avg = window.reduce((a, b) => a + b, 0) / window.length;
    let f: number;
    if (avg >= baseScore) f = 1;
    else if (baseScore <= start) f = 0;
    else f = Math.max(0, (avg - start) / (baseScore - start));
    best = Math.max(best, f);
  }
  return Math.min(1, best);
}

export const flowerCount = (b: number) => Math.round(b * MAX_FLOWERS);

export function stageName(g: number): string {
  if (g === 0) return "Tohum";
  if (g < 0.2) return "Filiz";
  if (g < 0.45) return "Fidan";
  if (g < 0.75) return "Genç ağaç";
  if (g < 1) return "Ağaç";
  return "Ulu ağaç";
}

/** "34 görev, 3 öğrenilen soru ve 1 haftalık notla büyüdü." */
export function effortText(e: Effort): string {
  const parts = [
    e.doneTasks ? `${e.doneTasks} görev` : null,
    e.learnedQuestions ? `${e.learnedQuestions} öğrenilen soru` : null,
    e.reflections ? `${e.reflections} haftalık not` : null,
  ].filter(Boolean) as string[];
  if (parts.length === 0) return "Tamamladığın her görevle büyüyecek.";
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} ve ${parts[parts.length - 1]}`;
  return `${list}${withSuffix(list)} büyüdü.`;
}

/** Türkçe "ile" eki: görevle, soruyla, notla */
export function withSuffix(word: string): string {
  const w = word.toLocaleLowerCase("tr-TR");
  const vowels = w.match(/[aeıioöuü]/g);
  const last = vowels?.[vowels.length - 1] ?? "a";
  const front = "eiöü".includes(last);
  const endsWithVowel = /[aeıioöuü]$/.test(w);
  return `${endsWithVowel ? "y" : ""}${front ? "le" : "la"}`;
}
