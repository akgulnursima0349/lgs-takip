// Deneme raporu hesapları (saf fonksiyonlar). Yalnızca ONAYLANMIŞ deneme kayıtlarıyla çalışır.
// Kurallar (Revizyon 3 rapor merkezi):
// - Toplam net, aynı denemenin ders netlerinin toplamıdır (aynı veri kümesi). Bir ders görünmüyorsa (ör. öğretmen
//   yalnızca kendi branşını görür) toplam hesaplanmaz; eksik toplam "toplam" diye gösterilmez.
// - Katılınmayan deneme kayıt değildir; sıfır net sayılmaz. Grafikte yalnızca kayıtlı denemeler yer alır.
// - Tek deneme "ilk ölçüm"dür; değişim ve eğilim üretilmez.
// - Net negatif olabilir.

export type ReportExam = { id: string; date: string; title: string; publisher: string | null };
export type ReportResult = { examId: string; code: string; questions: number; correct: number; wrong: number; blank: number; net: number };

export const ALL_SUBJECTS = ["turkce", "matematik", "fen", "inkilap", "ingilizce", "din"] as const;

const r2 = (v: number) => Math.round(v * 100) / 100;

export type Point = { examId: string; date: string; title: string; value: number | null };

export type ExamTotals = { examId: string; questions: number; correct: number; wrong: number; blank: number; net: number; complete: boolean };

export function examTotals(exams: ReportExam[], results: ReportResult[]): ExamTotals[] {
  return exams.map((e) => {
    const rs = results.filter((r) => r.examId === e.id);
    const complete = ALL_SUBJECTS.every((c) => rs.some((r) => r.code === c));
    const sum = (k: "questions" | "correct" | "wrong" | "blank") => rs.reduce((a, r) => a + r[k], 0);
    return { examId: e.id, questions: sum("questions"), correct: sum("correct"), wrong: sum("wrong"), blank: sum("blank"), net: r2(rs.reduce((a, r) => a + r.net, 0)), complete };
  });
}

/** Toplam net serisi: yalnızca altı dersi de görünen denemeler için değer, diğerleri null */
export function totalSeries(exams: ReportExam[], results: ReportResult[]): Point[] {
  const t = examTotals(exams, results);
  return exams.map((e, i) => ({ examId: e.id, date: e.date, title: e.title, value: t[i]!.complete ? t[i]!.net : null }));
}

export function subjectSeries(exams: ReportExam[], results: ReportResult[], code: string): Point[] {
  return exams
    .map((e) => {
      const r = results.find((x) => x.examId === e.id && x.code === code);
      return { examId: e.id, date: e.date, title: e.title, value: r ? r.net : null };
    })
    .filter((p) => p.value !== null);
}

/** Son iki değer arasındaki fark; iki ölçüm yoksa null (tek deneme ilk ölçümdür) */
export function lastChange(points: Point[]): number | null {
  const v = points.filter((p) => p.value !== null);
  if (v.length < 2) return null;
  return r2(v.at(-1)!.value! - v.at(-2)!.value!);
}

export type TargetRow = { code: string; target: number | null; latest: number | null; gap: number | null };

export function targetComparison(exams: ReportExam[], results: ReportResult[], targets: Record<string, number>, codes: readonly string[]): TargetRow[] {
  return codes.map((code) => {
    const s = subjectSeries(exams, results, code);
    const latest = s.at(-1)?.value ?? null;
    const target = targets[code] ?? null;
    return { code, target, latest, gap: target !== null && latest !== null ? r2(latest - target) : null };
  });
}

/** Grafik ölçeği: en büyük değer soru sayısı; negatif varsa alt sınır aşağı iner */
export function chartBounds(values: (number | null)[], max: number): { bottom: number; top: number; step: number } {
  const present = values.filter((v): v is number => v !== null);
  const step = max > 100 ? 100 : max > 50 ? 15 : max > 10 ? 5 : 2;
  const minV = Math.min(0, ...present);
  const bottom = minV < 0 ? -Math.ceil(-minV / step) * step : 0;
  const top = Math.max(max, ...present);
  return { bottom, top, step };
}
