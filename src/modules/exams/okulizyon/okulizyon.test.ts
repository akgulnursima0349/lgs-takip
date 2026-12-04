// Okulizyon ayrıştırıcısı testleri. Yalnızca SENTETİK PDF'ler kullanılır (tests/fixtures/okulizyon, üretici:
// scripts/fixtures/okulizyon_sentetik.py). Gerçek örnekler depoya girmez; yerel denetim: npm run okulizyon:yerel
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { looksLikePdf, parseOkulizyonPdf, type ParsedExam } from "./index";
import { groupRows, parseOkulizyonPage, parseTrNumber } from "./parse";

const FIX = join(process.cwd(), "tests", "fixtures", "okulizyon");
const load = (name: string) => new Uint8Array(readFileSync(join(FIX, name)));

async function ok(name: string): Promise<ParsedExam> {
  const r = await parseOkulizyonPdf(load(name));
  if (!r.ok) throw new Error(`${name}: ${r.code} ${r.message}`);
  return r.exam;
}
const subj = (e: ParsedExam, code: string) => e.subjects.find((s) => s.code === code)!;

describe("Okulizyon: A kitapçığı (sentetik)", async () => {
  const e = await ok("sentetik-a.pdf");

  it("başlık, yayınevi tahmini, kitapçık ve Türkçe karakterli öğrenci adı", () => {
    expect(e.title).toBe("8. SINIF SENTETİK Y. LGS 1.DENEME");
    expect(e.publisherGuess).toBe("SENTETİK Y.");
    expect(e.booklet).toBe("A");
    expect(e.studentName).toBe("ADA ÖRNEK (SENTETİK)");
  });

  it("puan Türkçe ondalık biçiminden ve dereceler katılımcı sayılarıyla", () => {
    expect(e.score).toBe(412.375);
    expect(e.rankings.sinif).toEqual({ rank: 3, participants: 30 });
    expect(e.rankings.genel).toEqual({ rank: 2500, participants: 90000 });
  });

  it("altı ders LGS sırasıyla ve soru sayılarıyla", () => {
    expect(e.subjects.map((s) => [s.code, s.questionCount])).toEqual([
      ["turkce", 20], ["inkilap", 10], ["din", 10], ["ingilizce", 10], ["matematik", 20], ["fen", 20],
    ]);
  });

  it("boş soru konumları korunur: başta, ortada ve sonda (parçalı yazılmış satır dahil)", () => {
    const tr = subj(e, "turkce");
    expect(tr.blankQuestions).toEqual([1, 5, 20]);
    expect(tr.answers[0]).toBe(" ");
    expect(tr.answers[19]).toBe(" ");
    expect(tr.answers).toHaveLength(20);
    expect(subj(e, "matematik").blankQuestions).toEqual([6]);
    expect(subj(e, "ingilizce").blankQuestions).toEqual([2, 3]);
    expect(subj(e, "inkilap").blankQuestions).toEqual([10]);
  });

  it("yanlışlar anahtarla karşılaştırılarak bulunur; küçük harf yanlışla tutarlı", () => {
    expect(subj(e, "turkce").wrongQuestions).toEqual([3, 11]);
    expect(subj(e, "matematik").wrongQuestions).toEqual([2, 7, 15]);
    for (const s of e.subjects) for (const q of s.wrongQuestions) expect(s.answers[q - 1]).toMatch(/[a-e]/);
    expect(subj(e, "din").wrongQuestions).toEqual([]);
  });

  it("net = doğru − yanlış/3, iki basamağa yuvarlanır; raporlanan ve hesaplanan ayrı", () => {
    const tr = subj(e, "turkce"); // 15 doğru, 2 yanlış
    expect([tr.correct, tr.wrong, tr.blank]).toEqual([15, 2, 3]);
    expect(tr.netCalculated).toBe(14.33);
    expect(tr.net).toBe(14.33);
    expect(subj(e, "ingilizce").netCalculated).toBe(6.67); // 7 − 1/3
    expect(subj(e, "fen").netCalculated).toBe(18.67);
  });

  it("uzun kazanım metni sayı sütunlarına taşsa da değerler ayrılır", () => {
    const long = e.outcomes.find((o) => o.text.startsWith("Sentetik uzun kazanım metni"));
    expect(long).toBeDefined();
    expect(long!.text.length).toBeGreaterThan(120); // 4 pt yazıyla x=309'dan başlayıp S sütununu (≈542) aşar
    expect([long!.questionCount, long!.correct, long!.wrong, long!.successPct]).toEqual([10, 7, 1, 70]);
    const fenLong = e.outcomes.find((o) => o.subjectCode === "fen" && o.text.includes("klimatoloji"));
    expect(fenLong!.text).toContain("adları söyler.");
  });

  it("Türkçe karakterli kazanım metinleri bozulmaz", () => {
    expect(e.outcomes.some((o) => o.text.includes("ğüşıöç İĞÜŞÖÇ"))).toBe(true);
  });

  it("Fen kazanım toplamı tutarsız: uyarı verilir, ham değerler korunur", () => {
    const fen = e.outcomes.filter((o) => o.subjectCode === "fen");
    expect(fen.reduce((a, o) => a + o.questionCount, 0)).toBe(22);
    expect(e.warnings.find((w) => w.code === "OUTCOME_SUM_MISMATCH")?.subject).toBe("fen");
    expect(e.warnings.filter((w) => w.code === "OUTCOME_SUM_MISMATCH")).toHaveLength(1);
  });

  it("tarih belgede yok: yönetici girmeli", () => {
    expect(e.warnings.some((w) => w.code === "DATE_MISSING")).toBe(true);
  });
});

describe("Okulizyon: B kitapçığı ve çok boş soru (sentetik)", async () => {
  const e = await ok("sentetik-b.pdf");
  it("B kitapçığı ve kısaltmasız yayınevi", () => {
    expect(e.booklet).toBe("B");
    expect(e.publisherGuess).toBe("ÖRNEK YAYINCILIK");
    expect(e.warnings.some((w) => w.code === "PUBLISHER_ABBREVIATED")).toBe(false);
  });
  it("çok sayıda ve ardışık boş soru", () => {
    expect(subj(e, "matematik").blankQuestions).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(subj(e, "inkilap").blankQuestions).toEqual([1, 2, 3, 4, 5]);
    expect(subj(e, "ingilizce").blankQuestions).toEqual([1, 2, 3, 4, 5, 6]);
    expect(subj(e, "turkce").blankQuestions).toEqual([2, 6, 7, 8, 9, 13, 14, 19]);
  });
  it("tutarlı kazanım tablosunda uyarı yok", () => {
    expect(e.warnings.some((w) => w.code === "OUTCOME_SUM_MISMATCH")).toBe(false);
  });
});

describe("Okulizyon: reddedilen belgeler", () => {
  const cases: [string, string][] = [
    ["sentetik-iki-sayfa.pdf", "MULTI_PAGE"],
    ["sentetik-tutarsiz-ders.pdf", "SUBJECT_MISMATCH"],
    ["sentetik-harf-celiskisi.pdf", "CASE_CONFLICT"],
    ["sentetik-tanimsiz.pdf", "NO_TEXT"],
    ["sentetik-sifreli.pdf", "ENCRYPTED"],
  ];
  for (const [file, code] of cases) {
    it(`${file} → ${code}`, async () => {
      const r = await parseOkulizyonPdf(load(file));
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe(code);
        expect(r.message.length).toBeGreaterThan(10);
      }
    });
  }

  it("PDF olmayan dosya (imza yok)", async () => {
    const r = await parseOkulizyonPdf(new TextEncoder().encode("Bu bir PDF değil %%EOF"));
    expect(r).toMatchObject({ ok: false, code: "NOT_PDF" });
  });
  it("yarım yüklenmiş PDF (dosya sonu işareti yok)", async () => {
    const full = load("sentetik-a.pdf");
    const r = await parseOkulizyonPdf(full.subarray(0, Math.floor(full.length / 2)));
    expect(r).toMatchObject({ ok: false, code: "NOT_PDF" });
  });
  it("boş dosya", async () => {
    expect(await parseOkulizyonPdf(new Uint8Array())).toMatchObject({ ok: false, code: "EMPTY" });
  });
  it("5 MB sınırını aşan dosya", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(new TextEncoder().encode("%PDF-1.4"));
    expect(await parseOkulizyonPdf(big)).toMatchObject({ ok: false, code: "TOO_LARGE" });
  });
  it("imzası doğru ama içi bozuk PDF", async () => {
    const r = await parseOkulizyonPdf(new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Catalog >> bozuk\n%%EOF"));
    expect(r.ok).toBe(false);
  });
  it("kazanım bölümü olmayan belge okunur ama açık uyarı verir", async () => {
    const e = await ok("sentetik-kazanimsiz.pdf");
    expect(e.outcomes).toEqual([]);
    expect(e.warnings.some((w) => w.code === "OUTCOMES_MISSING")).toBe(true);
  });
});

describe("Okulizyon: yardımcılar", () => {
  it("Türkçe sayı biçimi", () => {
    expect(parseTrNumber("16,33")).toBe(16.33);
    expect(parseTrNumber("-1,33")).toBe(-1.33);
    expect(parseTrNumber("412,375")).toBe(412.375);
    expect(parseTrNumber("20")).toBe(20);
    expect(parseTrNumber("1.234")).toBeNull();
    expect(parseTrNumber("12a")).toBeNull();
  });
  it("PDF imzası", () => {
    expect(looksLikePdf(load("sentetik-a.pdf"))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("GIF89a.........%%EOF"))).toBe(false);
  });
  it("satır gruplama y toleransıyla", () => {
    const rows = groupRows([
      { str: "b", x: 20, y: 100.5, w: 5, size: 7, mono: false },
      { str: "a", x: 10, y: 100, w: 5, size: 7, mono: false },
      { str: "c", x: 10, y: 110, w: 5, size: 7, mono: false },
    ]);
    expect(rows.map((r) => r.map((i) => i.str).join(""))).toEqual(["ab", "c"]);
  });
  it("öğesi olmayan sayfa reddedilir", () => {
    expect(() => parseOkulizyonPage({ width: 595, height: 842, items: [] })).toThrow(/okunabilir metin yok/);
  });
});
