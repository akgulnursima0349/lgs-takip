import { describe, expect, it } from "vitest";
import { bloom, effortPoints, effortText, flowerCount, growth, stageName } from "./growth";

describe("ağacın büyümesi (emek)", () => {
  it("puanlar: görev 1, öğrenilen soru 2, haftalık not 3", () => {
    expect(effortPoints({ doneTasks: 10, learnedQuestions: 3, reflections: 2 })).toBe(22);
  });
  it("sıfırdan tam ağaca, hiç geri gitmeden", () => {
    expect(growth(0)).toBe(0);
    expect(growth(300)).toBe(1);
    expect(growth(10_000)).toBe(1);
    let prev = 0;
    for (let p = 0; p <= 400; p += 5) { const g = growth(p); expect(g).toBeGreaterThanOrEqual(prev); prev = g; }
  });
  it("evre adları", () => {
    expect(stageName(0)).toBe("Tohum");
    expect(stageName(growth(5))).toBe("Filiz");
    expect(stageName(1)).toBe("Ulu ağaç");
  });
});

describe("çiçekler (deneme puanı)", () => {
  const e = (scores: number[]) => scores.map((s, i) => ({ date: `2026-0${i + 1}-01`, score: s }));
  it("hedef veya puan yoksa çiçek yok", () => {
    expect(bloom(e([400]), null)).toBe(0);
    expect(bloom([], 450)).toBe(0);
  });
  it("ilk deneme başlangıçtır", () => {
    expect(bloom(e([400]), 450)).toBe(0);
  });
  it("hedefe yaklaştıkça açar", () => {
    expect(bloom(e([400, 450, 450]), 450)).toBeCloseTo((433.33 - 400) / 50, 2);
  });
  it("kötü denemeden sonra çiçekler solmaz", () => {
    const before = bloom(e([400, 440, 440, 440]), 450);
    const after = bloom(e([400, 440, 440, 440, 300, 300]), 450);
    expect(after).toBe(before);
    expect(flowerCount(after)).toBeGreaterThan(0);
  });
  it("hedefe ulaşınca bütün çiçekler açar", () => {
    expect(flowerCount(bloom(e([400, 460, 470, 480]), 450))).toBe(8);
  });
});

describe("emek cümlesi", () => {
  it("Türkçe ekler doğru", () => {
    expect(effortText({ doneTasks: 34, learnedQuestions: 0, reflections: 0 })).toBe("34 görevle büyüdü.");
    expect(effortText({ doneTasks: 34, learnedQuestions: 3, reflections: 0 })).toBe("34 görev ve 3 öğrenilen soruyla büyüdü.");
    expect(effortText({ doneTasks: 34, learnedQuestions: 3, reflections: 1 })).toBe("34 görev, 3 öğrenilen soru ve 1 haftalık notla büyüdü.");
    expect(effortText({ doneTasks: 0, learnedQuestions: 0, reflections: 0 })).toMatch(/büyüyecek/);
  });
});
