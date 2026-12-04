import { describe, expect, it } from "vitest";
import { countdown } from "./countdown";
import { quoteOfDay, type Quote } from "./quote";
import { approach, approachSentence, approxPercentile } from "./target";
import { addDays } from "../planning/dates";

describe("sınav sayacı", () => {
  it("4 Aralık 2026'da 191 gün", () => {
    expect(countdown("2026-12-04", "2027-06-13", "2026-09-08")).toMatchObject({ kind: "before", days: 191 });
  });
  it("sınav günü ve sonrası", () => {
    expect(countdown("2027-06-13", "2027-06-13", "2026-09-08")).toEqual({ kind: "today" });
    expect(countdown("2027-06-14", "2027-06-13", "2026-09-08")).toEqual({ kind: "after" });
  });
  it("ilerleme oranı 0–1 arasında", () => {
    const c = countdown("2026-09-01", "2027-06-13", "2026-09-08");
    expect(c.kind === "before" && c.progress).toBe(0);
  });
});

describe("günün sözü", () => {
  const quotes: Quote[] = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, text: `s${i + 1}`, author: null, tag: i < 10 ? "calm" : "general" }));
  it("60 gün boyunca tekrar etmez", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) seen.add(quoteOfDay(quotes, addDays("2026-12-04", i), "2027-06-13")!.id);
    expect(seen.size).toBe(60);
  });
  it("aynı gün aynı söz", () => {
    expect(quoteOfDay(quotes, "2026-12-04", "2027-06-13")).toEqual(quoteOfDay([...quotes].reverse(), "2026-12-04", "2027-06-13"));
  });
  it("sınava 7 gün kala yalnızca sakinleştirici sözler", () => {
    for (let i = 0; i < 10; i++) expect(quoteOfDay(quotes, addDays("2027-06-06", i), "2027-06-13")!.tag).toBe("calm");
  });
  it("söz yoksa null", () => {
    expect(quoteOfDay([], "2026-12-04", "2027-06-13")).toBeNull();
  });
});

describe("hedef yaklaşımı", () => {
  it("deneme yokken", () => {
    expect(approach([], 450)).toEqual({ kind: "no_exams" });
    expect(approachSentence({ kind: "no_exams" }, 450)).toMatch(/İlk denemen/);
  });
  it("tek deneme: ilk ölçüm, eğilim yok", () => {
    const a = approach([{ date: "2026-10-01", score: 400 }], 450);
    expect(a).toMatchObject({ kind: "position", position: 400, trend: null, gap: 50, band: "on_way" });
    expect(approachSentence(a, 450)).toMatch(/İlk denemende/);
  });
  it("son üç denemenin ortalaması ve yön", () => {
    const a = approach([
      { date: "2026-09-01", score: 300 }, { date: "2026-10-01", score: 420 },
      { date: "2026-11-01", score: 430 }, { date: "2026-12-01", score: 440 },
    ], 440);
    expect(a).toMatchObject({ position: 430, trend: "up", gap: 10, band: "near", count: 4 });
  });
  it("hedefin üzerinde; düşüşte de cümle nötr", () => {
    const a = approach([{ date: "1", score: 470 }, { date: "2", score: 460 }, { date: "3", score: 450 }], 440);
    expect(a).toMatchObject({ band: "above", trend: "down" });
    expect(approachSentence(a, 440)).not.toMatch(/kötü|düştü|başarısız/);
  });
  it("puan gösterilmiyorsa cümlede sayı yok", () => {
    const a = approach([{ date: "1", score: 400 }, { date: "2", score: 410 }, { date: "3", score: 420 }], 450);
    expect(approachSentence(a, 450, false)).not.toMatch(/\d/);
    expect(approachSentence(approach([{ date: "1", score: 470 }], 440), 440, false)).not.toMatch(/\d/);
  });
  it("puansız denemeler", () => {
    expect(approach([{ date: "1", score: null }], 450)).toEqual({ kind: "no_score", count: 1 });
  });
  it("yaklaşık yüzdelik", () => {
    expect(approxPercentile(2500, 90000)).toBe(2.8);
    expect(approxPercentile(null, 100)).toBeNull();
  });
});
