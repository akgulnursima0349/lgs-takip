// Okulizyon sonuç belgesi ayrıştırıcısının veri türleri.
// Ayrıştırıcı sürümü belge yapısı değiştikçe artırılır; veri tabanı her kaydın hangi sürümle okunduğunu saklar.

export const PARSER_VERSION = "okulizyon-tek@1";

/** Veri tabanındaki subjects.code değerleri, belgedeki sıra ile */
export const SUBJECT_CODES = ["turkce", "inkilap", "din", "ingilizce", "matematik", "fen"] as const;
export type SubjectCode = (typeof SUBJECT_CODES)[number];

/** LGS soru sayıları. Belgedeki ders tablosu bunlarla uyuşmazsa belge desteklenmez. */
export const LGS_QUESTION_COUNTS: Record<SubjectCode, number> = {
  turkce: 20,
  inkilap: 10,
  din: 10,
  ingilizce: 10,
  matematik: 20,
  fen: 20,
};

export const SUBJECT_LABELS: Record<SubjectCode, string> = {
  turkce: "Türkçe",
  inkilap: "İnkılap Tarihi",
  din: "Din Kültürü",
  ingilizce: "İngilizce",
  matematik: "Matematik",
  fen: "Fen Bilimleri",
};

/** pdf.js metin öğesi, sayfa üstünden ölçülen koordinatlarla */
export type TextItem = {
  str: string;
  x: number;
  /** Taban çizgisinin sayfa ÜSTÜNDEN uzaklığı (pt) */
  y: number;
  w: number;
  size: number;
  mono: boolean;
};

export type PageText = { width: number; height: number; items: TextItem[] };

export type ParseWarning = {
  code:
    | "DATE_MISSING"
    | "PUBLISHER_ABBREVIATED"
    | "STUDENT_NAME_MISSING"
    | "SCORE_MISSING"
    | "OUTCOMES_MISSING"
    | "OUTCOME_SUM_MISMATCH"
    | "OUTCOME_ROW_UNREADABLE"
    | "OUTCOME_ROW_PERCENT";
  severity: "info" | "warning";
  subject?: SubjectCode;
  message: string;
};

export type ParsedSubject = {
  code: SubjectCode;
  questionCount: number;
  /** Belgedeki ders tablosundan (raporlanan) */
  correct: number;
  wrong: number;
  net: number;
  successPct: number | null;
  /** Hesaplanan: cevap dizisi ile anahtar karşılaştırması */
  blank: number;
  netCalculated: number;
  /** Soru sırasıyla; boş soru boşluk karakteri. Büyük harf doğru, küçük harf yanlış (belgedeki gibi). */
  answers: string;
  key: string;
  wrongQuestions: number[];
  blankQuestions: number[];
};

export type ParsedOutcome = {
  subjectCode: SubjectCode;
  rowNo: number;
  text: string;
  questionCount: number;
  correct: number;
  wrong: number;
  successPct: number | null;
};

export type Ranking = { rank: number | null; participants: number | null };

export type ParsedExam = {
  parser: typeof PARSER_VERSION;
  title: string;
  publisherGuess: string | null;
  studentName: string | null;
  booklet: "A" | "B";
  score: number | null;
  rankings: Partial<Record<"sinif" | "kurum" | "ilce" | "il" | "genel", Ranking>>;
  subjects: ParsedSubject[];
  outcomes: ParsedOutcome[];
  warnings: ParseWarning[];
};

export type ParseErrorCode =
  | "NOT_PDF"
  | "TOO_LARGE"
  | "EMPTY"
  | "ENCRYPTED"
  | "BROKEN"
  | "TIMEOUT"
  | "MULTI_PAGE"
  | "NO_TEXT"
  | "UNKNOWN_LAYOUT"
  | "AMBIGUOUS_LAYOUT"
  | "SUBJECT_TABLE"
  | "ANSWER_ALIGNMENT"
  | "ANSWER_CHARS"
  | "BOOKLET"
  | "CASE_CONFLICT"
  | "SUBJECT_MISMATCH"
  | "NET_MISMATCH"
  | "TOTAL_MISMATCH";

export type ParseResult = { ok: true; exam: ParsedExam } | { ok: false; code: ParseErrorCode; message: string };

export class OkulizyonError extends Error {
  constructor(
    public code: ParseErrorCode,
    message: string,
  ) {
    super(message);
  }
}
