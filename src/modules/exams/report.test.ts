import { describe, expect, it } from "vitest";
import { chartBounds, examTotals, lastChange, subjectSeries, targetComparison, totalSeries, type ReportExam, type ReportResult } from "./report";

const exams: ReportExam[] = [
  { id: "e1", date: "2026-10-01", title: "Sentetik 1", publisher: null },
  { id: "e2", date: "2026-11-01", title: "Sentetik 2", publisher: null },
];
const row = (examId: string, code: string, q: number, d: number, y: number): ReportResult => ({
  examId, code, questions: q, correct: d, wrong: y, blank: q - d - y, net: Math.round((d - y / 3) * 100) / 100,
});
const full = (examId: string, ingD: number, ingY: number): ReportResult[] => [
  row(examId, "turkce", 20, 17, 2),
  row(examId, "matematik", 20, 15, 3),
  row(examId, "fen", 20, 18, 1),
  row(examId, "inkilap", 10, 9, 0),
  row(examId, "ingilizce", 10, ingD, ingY),
  row(examId, "din", 10, 10, 0),
];

describe("deneme raporu hesapları", () => {
  const results = [...full("e1", 1, 6), ...full("e2", 7, 1)];

  it("toplam net, aynı denemenin ders netlerinin toplamıdır", () => {
    const t = examTotals(exams, results);
    const sum = results.filter((r) => r.examId === "e2").reduce((a, r) => a + r.net, 0);
    expect(t[1]!.net).toBe(Math.round(sum * 100) / 100);
    expect(t[1]!.questions).toBe(90);
    expect(t[1]!.correct + t[1]!.wrong + t[1]!.blank).toBe(90);
  });

  it("negatif ders neti desteklenir ve toplamı düşürür", () => {
    const ing = subjectSeries(exams, results, "ingilizce");
    expect(ing[0]!.value).toBe(-1); // 1 − 6/3
    expect(chartBounds(ing.map((p) => p.value), 10).bottom).toBeLessThan(0);
  });

  it("bir ders görünmüyorsa (öğretmen) toplam üretilmez", () => {
    const onlyTr = results.filter((r) => r.code === "turkce");
    expect(totalSeries(exams, onlyTr).every((p) => p.value === null)).toBe(true);
    expect(subjectSeries(exams, onlyTr, "turkce")).toHaveLength(2);
  });

  it("katılınmayan deneme sıfır sayılmaz: kaydı olmayan ders serisinde nokta yok", () => {
    const missing = results.filter((r) => !(r.examId === "e1" && r.code === "fen"));
    expect(subjectSeries(exams, missing, "fen").map((p) => p.examId)).toEqual(["e2"]);
    expect(totalSeries(exams, missing)[0]!.value).toBeNull();
  });

  it("değişim yalnızca iki ölçüm varsa; tek deneme ilk ölçümdür", () => {
    expect(lastChange(totalSeries(exams, results))).toBeCloseTo(examTotals(exams, results)[1]!.net - examTotals(exams, results)[0]!.net, 2);
    expect(lastChange(totalSeries([exams[0]!], full("e1", 1, 6)))).toBeNull();
  });

  it("puan ölçeği okunur aralıklarla (en çok 6 çizgi)", () => {
    const b = chartBounds([412.375, 305.125], 500);
    expect((b.top - b.bottom) / b.step).toBeLessThanOrEqual(6);
  });

  it("hedef karşılaştırması son denemeyle", () => {
    const t = targetComparison(exams, results, { turkce: 18, din: 9 }, ["turkce", "din", "fen"]);
    expect(t[0]).toEqual({ code: "turkce", target: 18, latest: 16.33, gap: -1.67 });
    expect(t[1]!.gap).toBe(1);
    expect(t[2]!.target).toBeNull();
  });
});
