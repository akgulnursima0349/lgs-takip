// Okulizyon tek öğrenci / tek sayfa sonuç belgesi ayrıştırıcısı (okulizyon-tek@1).
//
// Yöntem: pdf.js metin öğelerinin KOORDİNATLARI. Bölgeler sabit konumla değil başlık metinleriyle bulunur;
// değerler başlık sütunlarının merkezlerine göre atanır. Tanınmayan veya belirsiz yapıda tahmin yapılmaz:
// OkulizyonError fırlatılır ve belge reddedilir. Doğrulanan yapı: docs/okulizyon/ORNEK-ANALIZI.md.
//
// Bu dosya saf fonksiyonlardan oluşur (PDF okumaz); birim testleri sentetik öğelerle de çalışabilir.

import {
  LGS_QUESTION_COUNTS,
  OkulizyonError,
  PARSER_VERSION,
  SUBJECT_CODES,
  SUBJECT_LABELS,
  type PageText,
  type ParsedExam,
  type ParsedOutcome,
  type ParsedSubject,
  type ParseWarning,
  type Ranking,
  type SubjectCode,
  type TextItem,
} from "./types";

const ROW_TOLERANCE = 1.3;

/** Belgedeki kısa kodlar (cevap bloğu ve kazanım grubu) */
const SHORT_CODE: Record<string, SubjectCode> = {
  TÜR: "turkce",
  TAR: "inkilap",
  DİN: "din",
  İNG: "ingilizce",
  MAT: "matematik",
  FEN: "fen",
};

/** Ders tablosu ve kazanım başlıklarındaki adlar */
const TABLE_NAME: Record<string, SubjectCode> = {
  "türkçe": "turkce",
  tarih: "inkilap",
  "din k.ve a.b.": "din",
  "din k. ve a.b.": "din",
  "ingilizce": "ingilizce",
  "i̇ngilizce": "ingilizce",
  matematik: "matematik",
  fen: "fen",
};

const GROUP_RE = /^(Sözel|Sayısal)\s*\((TÜR|TAR|DİN|İNG|MAT|FEN)\)$/u;
const KEY_LABEL_RE = /^Cevap\s*Anh\.?\s*([A-Z])?$/u;

function clean(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

function trLower(s: string) {
  return clean(s).toLocaleLowerCase("tr-TR");
}

function tableSubject(label: string): SubjectCode | undefined {
  return TABLE_NAME[trLower(label)];
}

/** Türkçe sayı biçimi: "16,33", "-1,33", "412,375", "300" */
export function parseTrNumber(s: string): number | null {
  const t = s.trim();
  if (!/^-?\d+(,\d+)?$/.test(t)) return null;
  return Number(t.replace(",", "."));
}

const center = (it: { x: number; w: number }) => it.x + it.w / 2;

/** Aynı satırdaki öğeleri gruplar (y'ye göre), her satır x'e göre sıralı */
export function groupRows(items: TextItem[]): TextItem[][] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const it of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0]!.y - it.y) <= ROW_TOLERANCE) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

type Token = { text: string; x0: number; x1: number };

/** Bir öğeyi boşluklara göre parçalara ayırır; her parçanın x aralığı karakter başına eşit genişlikle tahmin edilir. */
function tokens(it: TextItem): Token[] {
  const n = it.str.length;
  if (!n) return [];
  const cw = it.w / n;
  const out: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(it.str))) out.push({ text: m[0], x0: it.x + m.index * cw, x1: it.x + (m.index + m[0].length) * cw });
  return out;
}

/** Sayısal parçaları en yakın sütun merkezine atar. Atanamayan veya iki kez atanan değer belirsizliktir. */
function assignColumns(
  toks: Token[],
  columns: Record<string, number>,
  tolerance: number,
): { values: Record<string, string>; unassigned: Token[]; duplicate: boolean } {
  const values: Record<string, string> = {};
  const unassigned: Token[] = [];
  let duplicate = false;
  for (const t of toks) {
    const c = (t.x0 + t.x1) / 2;
    let best: string | null = null;
    let bestD = Infinity;
    for (const [name, cx] of Object.entries(columns)) {
      const d = Math.abs(c - cx);
      if (d < bestD) {
        bestD = d;
        best = name;
      }
    }
    if (!best || bestD > tolerance) unassigned.push(t);
    else if (values[best] !== undefined) duplicate = true;
    else values[best] = t.text;
  }
  return { values, unassigned, duplicate };
}

function findAll(items: TextItem[], pred: (s: string) => boolean) {
  return items.filter((i) => pred(clean(i.str)));
}

function findOne(items: TextItem[], label: string, what: string): TextItem {
  const found = findAll(items, (s) => s === label);
  if (found.length === 0) throw new OkulizyonError("UNKNOWN_LAYOUT", `Belgede "${what}" bölümü bulunamadı. Bu belge yapısı desteklenmiyor.`);
  if (found.length > 1) {
    throw new OkulizyonError("AMBIGUOUS_LAYOUT", `Belgede birden çok "${what}" bölümü var (birden çok öğrenci olabilir). Bu yapı henüz desteklenmiyor.`);
  }
  return found[0]!;
}

function sameRow(items: TextItem[], y: number) {
  return items.filter((i) => Math.abs(i.y - y) <= ROW_TOLERANCE);
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function parseOkulizyonPage(page: PageText): ParsedExam {
  const items = page.items.filter((i) => i.str.trim() !== "");
  if (items.length < 60) {
    throw new OkulizyonError("NO_TEXT", "Belgede okunabilir metin yok (taranmış veya boş belge). Yalnızca Okulizyon'un ürettiği PDF desteklenir.");
  }
  const mid = page.width / 2;
  const left = items.filter((i) => i.x < mid);
  const right = items.filter((i) => i.x >= mid);
  const warnings: ParseWarning[] = [];

  // Zorunlu çapalar: tek öğrenci, tek sayfa yapısı
  findOne(left, "SONUÇ BELGESİ", "Sonuç Belgesi");
  const soruNo = findOne(left, "Soru No", "Soru No");
  const toplam = findOne(left, "Toplam:", "Toplam");
  const dersHdr = findOne(left, "Ders", "Ders tablosu");

  // 1. Deneme adı: sağ üstte, kazanım başlığından önce gelen en büyük yazı
  const analysis = findAll(right, (s) => s === "DERSLERE GÖRE ANALİZ");
  if (analysis.length > 1) throw new OkulizyonError("AMBIGUOUS_LAYOUT", "Belgede birden çok kazanım analizi bölümü var. Bu yapı henüz desteklenmiyor.");
  const titleLimit = analysis[0]?.y ?? 45;
  const titleItems = right.filter((i) => i.y < titleLimit && i.size >= 8).sort((a, b) => a.x - b.x);
  const title = clean(titleItems.map((i) => i.str).join(" "));
  if (title.length < 3) throw new OkulizyonError("UNKNOWN_LAYOUT", "Deneme adı bulunamadı. Bu belge yapısı desteklenmiyor.");
  const pub = /SINIF\s+(.+?)\s+LGS\b/iu.exec(title)?.[1] ?? null;
  const publisherGuess = pub ? clean(pub) : null;
  if (publisherGuess && /\b[\p{Lu}]\.$/u.test(publisherGuess)) {
    warnings.push({
      code: "PUBLISHER_ABBREVIATED",
      severity: "info",
      message: `Yayınevi adı belgede kısaltılmış ("${publisherGuess}"). Gerekirse düzeltin.`,
    });
  }

  // 2. Öğrenci adı (yalnızca eşleştirme için). Numara, sınıf ve okul OKUNMAZ.
  let studentName: string | null = null;
  const ogrHdr = findAll(left, (s) => s === "Öğrenci");
  const numHdr = findAll(left, (s) => s === "Numara");
  if (ogrHdr.length === 1 && numHdr.length === 1) {
    const h = ogrHdr[0]!;
    const limit = numHdr[0]!.x - 2;
    const nameItems = left.filter((i) => i.y > h.y + 4 && i.y < h.y + 20 && i.x >= h.x - 2 && i.x + i.w <= limit + 1);
    const nm = clean(nameItems.sort((a, b) => a.x - b.x).map((i) => i.str).join(" "));
    studentName = nm.length >= 2 ? nm : null;
  }
  if (!studentName) {
    warnings.push({ code: "STUDENT_NAME_MISSING", severity: "warning", message: "Öğrenci adı okunamadı. Öğrenciyi elle seçip ayrıca onaylamanız gerekir." });
  }

  // 3. Puan ve dereceler
  let score: number | null = null;
  const rankings: ParsedExam["rankings"] = {};
  const lgs = findAll(left, (s) => s === "LGS");
  const turu = findAll(left, (s) => s === "Türü");
  const snf = findAll(left, (s) => s === "Snf");
  if (lgs.length === 1 && turu.length === 1 && snf.length === 1) {
    const puanCol = findAll(left, (s) => s === "Puan").find((p) => Math.abs(center(p) - center(turu[0]!)) > 15);
    const ortCol = findAll(left, (s) => s === "Ortalama")[0];
    const rankRow = sameRow(left, snf[0]!.y);
    const rankCols: Record<string, number> = {};
    for (const [label, key] of [["Snf", "sinif"], ["Kurum", "kurum"], ["İlçe", "ilce"], ["İl", "il"], ["Genel", "genel"]] as const) {
      const h = rankRow.find((i) => clean(i.str) === label);
      if (h) rankCols[key] = center(h);
    }
    const cols: Record<string, number> = { ...rankCols };
    if (puanCol) cols.puan = center(puanCol);
    if (ortCol) cols.ortalama = center(ortCol);
    const valueRow = sameRow(left, lgs[0]!.y).filter((i) => i !== lgs[0]);
    const { values } = assignColumns(valueRow.flatMap(tokens), cols, 9);
    score = values.puan ? parseTrNumber(values.puan) : null;
    const katilim = findAll(left, (s) => s === "Katılımlar:")[0];
    const partValues = katilim ? assignColumns(sameRow(left, katilim.y).filter((i) => i !== katilim).flatMap(tokens), rankCols, 9).values : {};
    for (const key of Object.keys(rankCols) as (keyof ParsedExam["rankings"])[]) {
      const r: Ranking = {
        rank: values[key] ? parseTrNumber(values[key]) : null,
        participants: partValues[key] ? parseTrNumber(partValues[key]) : null,
      };
      if (r.rank !== null || r.participants !== null) rankings[key] = r;
    }
  }
  if (score === null) warnings.push({ code: "SCORE_MISSING", severity: "warning", message: "Deneme puanı okunamadı. Puan grafiği bu deneme için boş kalır." });

  // 4. Ders tablosu
  const hdrRow = left.filter((i) => Math.abs(i.y - dersHdr.y) <= 2.5);
  const colOf = (label: string) => hdrRow.find((i) => clean(i.str) === label);
  const soruH = colOf("Soru");
  const dogruH = colOf("Doğru");
  const yanlisH = colOf("Yanlış");
  const netH = colOf("Net");
  if (!soruH || !dogruH || !yanlisH || !netH) {
    throw new OkulizyonError("SUBJECT_TABLE", "Ders tablosunun başlıkları (Soru, Doğru, Yanlış, Net) bulunamadı. Bu belge yapısı desteklenmiyor.");
  }
  const basari = left.find((i) => clean(i.str) === "Başarı" && Math.abs(i.y - dersHdr.y) < 12);
  const tableCols: Record<string, number> = { soru: center(soruH), dogru: center(dogruH), yanlis: center(yanlisH), net: center(netH) };
  if (basari) tableCols.basari = center(basari);
  // Ortalama sütunları da bilinsin ki değerler yanlış sütuna atanmasın
  for (const [i, h] of left.filter((i) => clean(i.str) === "Ort." && Math.abs(i.y - dersHdr.y) < 12).entries()) tableCols[`ort${i}`] = center(h);

  const table = new Map<SubjectCode, { soru: number; dogru: number; yanlis: number; net: number; basari: number | null }>();
  for (const it of left) {
    if (it.y <= dersHdr.y || it.y >= toplam.y || it.x > dogruH.x) continue;
    const code = tableSubject(it.str);
    if (!code) continue;
    if (table.has(code)) throw new OkulizyonError("AMBIGUOUS_LAYOUT", `Ders tablosunda "${SUBJECT_LABELS[code]}" iki kez geçiyor.`);
    const row = sameRow(left, it.y).filter((i) => i !== it);
    const { values, unassigned, duplicate } = assignColumns(row.flatMap(tokens), tableCols, 7);
    const soru = parseTrNumber(values.soru ?? "");
    const dogru = parseTrNumber(values.dogru ?? "");
    const yanlis = parseTrNumber(values.yanlis ?? "");
    const net = parseTrNumber(values.net ?? "");
    if (unassigned.length || duplicate || soru === null || dogru === null || yanlis === null || net === null) {
      throw new OkulizyonError("SUBJECT_TABLE", `${SUBJECT_LABELS[code]} satırındaki sayılar sütunlara güvenle ayrılamadı.`);
    }
    table.set(code, { soru, dogru, yanlis, net, basari: values.basari ? parseTrNumber(values.basari) : null });
  }
  for (const code of SUBJECT_CODES) {
    const r = table.get(code);
    if (!r) throw new OkulizyonError("SUBJECT_TABLE", `Ders tablosunda ${SUBJECT_LABELS[code]} satırı bulunamadı. Altı dersli LGS belgesi bekleniyor.`);
    if (r.soru !== LGS_QUESTION_COUNTS[code]) {
      throw new OkulizyonError("SUBJECT_TABLE", `${SUBJECT_LABELS[code]} soru sayısı ${r.soru}; LGS için ${LGS_QUESTION_COUNTS[code]} bekleniyor. Bu deneme türü desteklenmiyor.`);
    }
    if (r.dogru + r.yanlis > r.soru || r.dogru < 0 || r.yanlis < 0) {
      throw new OkulizyonError("SUBJECT_TABLE", `${SUBJECT_LABELS[code]} satırında doğru ve yanlış toplamı soru sayısını aşıyor.`);
    }
  }
  // Toplam satırı ders satırlarıyla tutarlı olmalı
  {
    const { values } = assignColumns(sameRow(left, toplam.y).filter((i) => i !== toplam).flatMap(tokens), tableCols, 7);
    const sum = (k: "soru" | "dogru" | "yanlis") => SUBJECT_CODES.reduce((a, c) => a + table.get(c)![k], 0);
    const netSum = round2(SUBJECT_CODES.reduce((a, c) => a + table.get(c)!.net, 0));
    const tS = parseTrNumber(values.soru ?? "");
    const tD = parseTrNumber(values.dogru ?? "");
    const tY = parseTrNumber(values.yanlis ?? "");
    const tN = parseTrNumber(values.net ?? "");
    if (tS !== sum("soru") || tD !== sum("dogru") || tY !== sum("yanlis") || tN === null || Math.abs(tN - netSum) > 0.02) {
      throw new OkulizyonError("TOTAL_MISMATCH", "Ders tablosunun Toplam satırı ders satırlarıyla uyuşmuyor. Belge eksik veya farklı biçimde.");
    }
  }

  // 5. Cevap dizileri: Soru No satırı sütun konumlarını verir; boş sorular konumlarından bulunur
  const soruNoMono = sameRow(left, soruNo.y).filter((i) => i.mono && i.x > soruNo.x + soruNo.w);
  if (soruNoMono.length !== 1) throw new OkulizyonError("ANSWER_ALIGNMENT", "Soru numarası satırı okunamadı; cevapların konumu belirlenemiyor.");
  const ref = soruNoMono[0]!;
  const origin = ref.x;
  const cw = ref.w / ref.str.length;
  const expectedNums = Array.from({ length: ref.str.length }, (_, i) => String((i + 1) % 10)).join("");
  if (ref.str !== expectedNums || cw < 2 || cw > 8) {
    throw new OkulizyonError("ANSWER_ALIGNMENT", "Soru numarası satırı beklenen biçimde değil; cevapların konumu belirlenemiyor.");
  }

  function readSequence(rowY: number, n: number, labelRight: number, allowBlank: boolean, what: string): string {
    const parts = sameRow(left, rowY).filter((i) => i.mono && i.x > labelRight);
    const cells: string[] = Array(n).fill(" ");
    const filled = new Set<number>();
    for (const p of parts) {
      for (let k = 0; k < p.str.length; k++) {
        const ch = p.str[k]!;
        const pos = (p.x + k * (p.w / p.str.length) - origin) / cw;
        const idx = Math.round(pos);
        if (Math.abs(pos - idx) > 0.3) throw new OkulizyonError("ANSWER_ALIGNMENT", `${what}: karakterler soru sütunlarıyla hizalı değil.`);
        if (ch === " ") continue;
        if (idx < 0 || idx >= n) throw new OkulizyonError("ANSWER_ALIGNMENT", `${what}: soru sayısının dışında cevap var.`);
        if (filled.has(idx)) throw new OkulizyonError("ANSWER_ALIGNMENT", `${what}: aynı soruya iki karakter düşüyor.`);
        filled.add(idx);
        cells[idx] = ch;
      }
    }
    const s = cells.join("");
    if (!allowBlank && s.includes(" ")) throw new OkulizyonError("ANSWER_CHARS", `${what}: cevap anahtarında boş soru olamaz.`);
    if (!(allowBlank ? /^[A-Ea-e ]+$/ : /^[A-E]+$/).test(s)) {
      throw new OkulizyonError("ANSWER_CHARS", `${what}: tanınmayan işaret var (yalnızca A–E harfleri ve boş bekleniyor).`);
    }
    return s;
  }

  const groups = left.filter((i) => GROUP_RE.test(clean(i.str)) && i.y > soruNo.y);
  const keyLabels = left.filter((i) => KEY_LABEL_RE.test(clean(i.str)));
  const answers = new Map<SubjectCode, { answers: string; key: string; booklet: string }>();
  for (const g of groups) {
    const code = SHORT_CODE[GROUP_RE.exec(clean(g.str))![2]!]!;
    if (answers.has(code)) throw new OkulizyonError("AMBIGUOUS_LAYOUT", `${SUBJECT_LABELS[code]} cevap satırı iki kez geçiyor (birden çok öğrenci olabilir).`);
    const kl = keyLabels.find((k) => k.y > g.y + 5 && k.y < g.y + 17);
    if (!kl) throw new OkulizyonError("ANSWER_ALIGNMENT", `${SUBJECT_LABELS[code]} için cevap anahtarı satırı bulunamadı.`);
    const letterInLabel = KEY_LABEL_RE.exec(clean(kl.str))![1];
    const letterItem = sameRow(left, kl.y).find((i) => !i.mono && i !== kl && /^[A-Z]$/.test(clean(i.str)) && i.x < origin);
    const booklet = letterInLabel ?? (letterItem ? clean(letterItem.str) : "");
    const n = table.get(code)!.soru;
    const labelRight = Math.max(g.x + g.w, kl.x + kl.w, letterItem ? letterItem.x + letterItem.w : 0);
    answers.set(code, {
      answers: readSequence(g.y, n, g.x + g.w, true, `${SUBJECT_LABELS[code]} öğrenci cevapları`),
      key: readSequence(kl.y, n, labelRight, false, `${SUBJECT_LABELS[code]} cevap anahtarı`),
      booklet,
    });
  }
  for (const code of SUBJECT_CODES) {
    if (!answers.has(code)) throw new OkulizyonError("ANSWER_ALIGNMENT", `${SUBJECT_LABELS[code]} cevap satırı bulunamadı.`);
  }
  const booklets = new Set([...answers.values()].map((a) => a.booklet));
  if (booklets.size !== 1) throw new OkulizyonError("BOOKLET", "Derslerin kitapçık türleri birbirinden farklı. Bu belge desteklenmiyor.");
  const booklet = [...booklets][0]!;
  if (booklet !== "A" && booklet !== "B") throw new OkulizyonError("BOOKLET", `Kitapçık türü okunamadı veya desteklenmiyor ("${booklet || "boş"}").`);

  // 6. Cevaplar anahtarla karşılaştırılır; harf büyüklüğü yalnızca ek denetimdir
  const subjects: ParsedSubject[] = SUBJECT_CODES.map((code) => {
    const t = table.get(code)!;
    const a = answers.get(code)!;
    const wrongQuestions: number[] = [];
    const blankQuestions: number[] = [];
    let correct = 0;
    for (let i = 0; i < t.soru; i++) {
      const s = a.answers[i]!;
      const k = a.key[i]!;
      if (s === " ") {
        blankQuestions.push(i + 1);
        continue;
      }
      const isCorrect = s.toUpperCase() === k;
      const upper = s === s.toUpperCase();
      if (isCorrect !== upper) {
        throw new OkulizyonError(
          "CASE_CONFLICT",
          `${SUBJECT_LABELS[code]} ${i + 1}. soru: harf büyüklüğü cevap anahtarıyla çelişiyor (büyük harf doğru, küçük harf yanlış olmalı). Belge doğrulanamadı.`,
        );
      }
      if (isCorrect) correct++;
      else wrongQuestions.push(i + 1);
    }
    if (correct !== t.dogru || wrongQuestions.length !== t.yanlis) {
      throw new OkulizyonError(
        "SUBJECT_MISMATCH",
        `${SUBJECT_LABELS[code]}: ders tablosundaki doğru/yanlış (${t.dogru}/${t.yanlis}) cevap anahtarıyla bulunanla (${correct}/${wrongQuestions.length}) uyuşmuyor.`,
      );
    }
    const netCalculated = round2(correct - wrongQuestions.length / 3);
    if (Math.abs(netCalculated - t.net) > 0.01) {
      throw new OkulizyonError("NET_MISMATCH", `${SUBJECT_LABELS[code]}: raporlanan net (${t.net}) doğru − yanlış/3 hesabıyla (${netCalculated}) uyuşmuyor.`);
    }
    return {
      code,
      questionCount: t.soru,
      correct: t.dogru,
      wrong: t.yanlis,
      net: t.net,
      successPct: t.basari,
      blank: blankQuestions.length,
      netCalculated,
      answers: a.answers,
      key: a.key,
      wrongQuestions,
      blankQuestions,
    };
  });

  // 7. Kazanım tablosu (sağ sütun). Okunamayan satır tahmin edilmez; o dersin kazanımları uyarıyla dışarıda kalır.
  const outcomes: ParsedOutcome[] = [];
  if (!analysis.length) {
    warnings.push({ code: "OUTCOMES_MISSING", severity: "warning", message: "Belgede kazanım analizi bölümü yok. Yalnızca ders sonuçları aktarılır." });
  } else {
    const rows = groupRows(right.filter((i) => i.y > analysis[0]!.y + 2));
    type Section = { code: SubjectCode; cols: Record<string, number>; rows: ParsedOutcome[]; broken: boolean };
    let current = null as Section | null;
    const done: Section[] = [];
    let rowNo = 0;
    for (const row of rows) {
      const first = clean(row[0]!.str);
      if (row.length === 1 && GROUP_RE.test(first)) continue;
      const hS = row.find((i) => clean(i.str) === "S");
      const hB = row.find((i) => clean(i.str) === "B%");
      if (hS && hB) {
        const code = tableSubject(first);
        const hD = row.find((i) => clean(i.str) === "D");
        const hY = row.find((i) => clean(i.str) === "Y");
        if (!code || !hD || !hY) throw new OkulizyonError("UNKNOWN_LAYOUT", "Kazanım tablosunda tanınmayan ders başlığı var.");
        if (done.some((d) => d.code === code) || current?.code === code) {
          throw new OkulizyonError("AMBIGUOUS_LAYOUT", `Kazanım tablosunda ${SUBJECT_LABELS[code]} iki kez geçiyor.`);
        }
        if (current) done.push(current);
        current = { code, cols: { S: center(hS), D: center(hD), Y: center(hY), B: center(hB) }, rows: [], broken: false };
        continue;
      }
      if (!current) continue;
      const numZone = current.cols.S! - 5;
      const textItems = row.filter((i) => i.x < numZone);
      const numItems = row.filter((i) => i.x >= numZone);
      const textStr = clean(textItems.map((i) => i.str).join(" "));
      const numOk = numItems.every((i) => /^[\d\s%]+$/.test(i.str));
      const { values, unassigned, duplicate } = assignColumns(numItems.flatMap(tokens), current.cols, 3.2);
      const S = parseTrNumber(values.S ?? "");
      const D = parseTrNumber(values.D ?? "");
      const Y = parseTrNumber(values.Y ?? "");
      const B = values.B !== undefined ? parseTrNumber(values.B.replace("%", "")) : null;
      if (!textStr || !numOk || unassigned.length || duplicate || S === null || D === null || Y === null) {
        current.broken = true;
        continue;
      }
      rowNo++;
      current.rows.push({ subjectCode: current.code, rowNo, text: textStr, questionCount: S, correct: D, wrong: Y, successPct: B });
      if (B !== null && S > 0 && Math.abs(B - Math.round((100 * D) / S)) > 1) {
        warnings.push({
          code: "OUTCOME_ROW_PERCENT",
          severity: "warning",
          subject: current.code,
          message: `${SUBJECT_LABELS[current.code]} kazanım satırı ${rowNo}: başarı yüzdesi doğru/soru oranıyla uyuşmuyor. Satır doğrulanana kadar analize girmez.`,
        });
      }
    }
    if (current) done.push(current);
    for (const d of done) {
      if (d.broken) {
        warnings.push({
          code: "OUTCOME_ROW_UNREADABLE",
          severity: "warning",
          subject: d.code,
          message: `${SUBJECT_LABELS[d.code]} kazanım tablosunda değerleri güvenle ayrılamayan satır var. Bu dersin kazanım sonuçları aktarılmaz; ders sonucu etkilenmez.`,
        });
        continue;
      }
      const sumS = d.rows.reduce((a, r) => a + r.questionCount, 0);
      const n = LGS_QUESTION_COUNTS[d.code];
      if (sumS !== n) {
        warnings.push({
          code: "OUTCOME_SUM_MISMATCH",
          severity: "warning",
          subject: d.code,
          message: `${SUBJECT_LABELS[d.code]} kazanım satırlarındaki soru toplamı ${sumS}, dersin soru sayısı ${n}. Ham değerler saklanır ama bu dersin kazanım sonuçları doğrulanana kadar analize girmez.`,
        });
      }
      outcomes.push(...d.rows);
    }
    const missing = SUBJECT_CODES.filter((c) => !done.some((d) => d.code === c));
    if (missing.length) {
      warnings.push({
        code: "OUTCOMES_MISSING",
        severity: "warning",
        message: `Kazanım tablosunda şu dersler yok: ${missing.map((c) => SUBJECT_LABELS[c]).join(", ")}.`,
      });
    }
  }

  warnings.push({ code: "DATE_MISSING", severity: "info", message: "Deneme tarihi Okulizyon belgesinde yer almaz. Tarihi siz girin." });

  return { parser: PARSER_VERSION, title, publisherGuess, studentName, booklet, score, rankings, subjects, outcomes, warnings };
}
