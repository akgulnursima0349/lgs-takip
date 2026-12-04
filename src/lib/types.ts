export type Role = "student" | "parent" | "teacher";

export type Profile = {
  id: string;
  role: Role;
  display_name: string;
  username: string;
  is_admin: boolean;
  is_active: boolean;
  must_change_password: boolean;
  privacy_ack_at: string | null;
};

export type Subject = { code: string; label: string; lgs_questions: number; minutes_per_question: number; color: string; sort: number };

export type Settings = {
  exam_date: string;
  school_year_start: string;
  show_countdown: boolean;
  show_quote: boolean;
  show_rankings_to_student: boolean;
  capacity_mode: "warn" | "block";
  mastery_threshold: number;
  mastery_min_questions: number;
};

export type CapacityRow = { weekday: number; minutes: number; is_rest_day: boolean };

export type TargetSchool = {
  id: string; name: string; is_primary: boolean;
  last_year_base_score: number | null; last_year_percentile: number | null; note: string | null; sort: number;
};

export type Exam = {
  id: string; title: string; publisher: string | null; exam_date: string; pdf_path: string;
  entry_mode: "parsed" | "manual" | "pdf_only"; score: number | null;
  general_rank: number | null; general_participants: number | null; uploaded_by: string | null; created_at: string;
};

export type ExamResult = {
  exam_id: string; subject_code: string; questions: number; correct: number; wrong: number; blank: number; net: number;
  wrong_questions: number[]; blank_questions: number[];
};

export type ExamOutcome = {
  id: string; exam_id: string; subject_code: string; row_no: number; text: string;
  questions: number; correct: number; wrong: number; success_pct: number | null; is_consistent: boolean;
};

export type Assignment = {
  id: string; teacher_id: string; subject_code: string; title: string; description: string | null; source: string | null;
  question_count: number | null; estimated_minutes: number; due_date: string; priority: "high" | "normal" | "low";
  teacher_checked_at: string | null; teacher_note: string | null; created_at: string;
};

export type TaskStatus = "todo" | "done" | "not_finished";
export type Task = {
  id: string; assignment_id: string; planned_date: string; question_count: number | null; estimated_minutes: number;
  status: TaskStatus; difficulty: "easy" | "ok" | "hard" | null;
  not_finished_reason: "time" | "understanding" | "tired" | "other" | null; completed_at: string | null; student_order: number | null;
};

export type CoordinationRequest = {
  id: string; assignment_id: string; from_user: string; kind: "postpone" | "reduce" | "split" | "move_day" | "other";
  message: string; status: "pending" | "accepted" | "declined" | "withdrawn"; response: string | null;
  responded_at: string | null; created_at: string;
};

export type Kudos = { id: string; from_user: string; message: string; created_at: string; seen_at: string | null };
export type Reflection = { week_start: string; best_thing: string | null; change_next: string | null; shared_with_parents: boolean };
export type Quote = { id: number; text: string; author: string | null; tag: "general" | "calm"; is_active: boolean };

export const REQUEST_KINDS: Record<CoordinationRequest["kind"], string> = {
  postpone: "Teslimi ertelemek",
  reduce: "Soru sayısını azaltmak",
  split: "Daha çok güne bölmek",
  move_day: "Çalışma gününü değiştirmek",
  other: "Başka bir öneri",
};
export const REASONS: Record<NonNullable<Task["not_finished_reason"]>, string> = {
  time: "Süre yetmedi",
  understanding: "Konuyu tam anlamadım",
  tired: "Çok yorgundum",
  other: "Başka bir sebep",
};
export const DIFFICULTY: Record<NonNullable<Task["difficulty"]>, string> = { easy: "Kolaydı", ok: "Normaldi", hard: "Zorlandım" };
export const PRIORITY: Record<Assignment["priority"], string> = { high: "Öncelikli", normal: "Normal", low: "Esnek" };

// ── Yanlış sorular ──
export type WqStatus = "new" | "ready" | "asked" | "explained" | "resolved" | "mastered" | "retained" | "dismissed";
export type WqReason = "topic" | "rule" | "calculation" | "attention" | "misread" | "time" | "method" | "two_options" | "no_idea" | "other";

export type WrongQuestion = {
  id: string; subject_code: string; source: "exam" | "manual"; exam_id: string | null; question_no: number | null;
  kind: "wrong" | "blank" | "manual"; source_note: string | null; status: WqStatus;
  student_reason: WqReason | null; teacher_reason: WqReason | null; student_note: string | null;
  teacher_explanation: string | null; resource_url: string | null; outcome_text: string | null; dismiss_reason: string | null;
  asked_at: string | null; approved_at: string | null; created_at: string; updated_at: string;
  outcome_file_id: string | null;
};
export type WqPhoto = { id: string; wrong_question_id: string; kind: "question" | "student_solution" | "teacher_solution" | "resolve"; path: string; uploaded_by: string | null; created_at: string };
export type WqEvent = { id: number; wrong_question_id: string; actor: string | null; action: string; note: string | null; created_at: string };
export type WqReview = { id: string; wrong_question_id: string; step: number; due_date: string; status: "pending" | "ok" | "again" | "cancelled"; done_at: string | null };

export const WQ_REASONS: Record<WqReason, string> = {
  topic: "Konu eksikliği",
  rule: "Kural veya formül eksikliği",
  calculation: "İşlem hatası",
  attention: "Dikkat hatası",
  misread: "Soruyu yanlış anlama",
  time: "Süre yetersizliği",
  method: "Yanlış çözüm yöntemi",
  two_options: "İki seçenek arasında kalma",
  no_idea: "Hiç çözememe",
  other: "Diğer",
};

export const WQ_STATUS_STUDENT: Record<WqStatus, string> = {
  new: "Fotoğrafını ekle",
  ready: "Hazır",
  asked: "Hocanda",
  explained: "Yeniden çözme sırası sende",
  resolved: "Hocan kontrol ediyor",
  mastered: "Öğrendin, tekrarı planlandı",
  retained: "Kalıcı",
  dismissed: "Takip dışı",
};

export const WQ_STATUS_ADULT: Record<WqStatus, string> = {
  new: "Fotoğraf bekleniyor",
  ready: "Öğrenci henüz sormadı",
  asked: "İnceleme bekliyor",
  explained: "Öğrenci yeniden çözecek",
  resolved: "Kontrol bekliyor",
  mastered: "Onaylandı, tekrarda",
  retained: "Kalıcı",
  dismissed: "Takip dışı",
};

export const WQ_EVENT: Record<string, string> = {
  created: "Kaydedildi",
  photo_question: "Soru fotoğrafı eklendi",
  photo_student_solution: "Öğrenci çözüm fotoğrafı ekledi",
  photo_resolve: "Yeniden çözüm fotoğrafı eklendi",
  photo_teacher_solution: "Öğretmen çözüm fotoğrafı ekledi",
  asked: "Öğretmene soruldu",
  teacher_note: "Öğretmen not ekledi",
  explained: "Öğretmen açıkladı, yeniden çözüm istedi",
  resolved: "Öğrenci yeniden çözdü",
  returned: "Öğretmen bir daha denemesini istedi",
  approved: "Öğretmen onayladı",
  review_ok: "Tekrar başarılı",
  review_again: "Tekrarda zorlandı",
  retained: "Kalıcı oldu",
  dismissed: "Takip dışı bırakıldı",
  reopened: "Yeniden takibe alındı",
};

// ── Kazanım dosyaları ve ders kayıtları ──
export type OutcomeStatus = "open" | "working" | "checking" | "resolved" | "reopened";
export type OutcomeFile = {
  id: string; subject_code: string; outcome_text: string; status: OutcomeStatus; source_exam_id: string | null;
  baseline_pct: number | null; opened_by: string | null; resolved_at: string | null; resolved_by: string | null; created_at: string; updated_at: string;
};
export type OutcomeEvent = { id: number; outcome_file_id: string; actor: string | null; action: string; kind: "note" | "lesson" | "homework" | "review" | null; note: string | null; created_at: string };
export type OutcomeCheck = { id: string; outcome_file_id: string; check_date: string; question_count: number; correct: number; new_questions: boolean; note: string | null; created_by: string | null; created_at: string };
export type Lesson = { id: string; teacher_id: string; subject_code: string; lesson_date: string; duration_minutes: number; topics: string; family_note: string | null; created_at: string };
export type LessonItem = { lesson_id: string; wrong_question_id: string | null; outcome_file_id: string | null };

export const OUTCOME_STATUS: Record<OutcomeStatus, string> = {
  open: "Açıldı",
  working: "Çalışılıyor",
  checking: "Kontrol testi yapıldı",
  resolved: "Giderildi",
  reopened: "Yeniden açıldı",
};
export const OUTCOME_WORK_KIND: Record<NonNullable<OutcomeEvent["kind"]>, string> = {
  note: "Not",
  lesson: "Konu tekrarı",
  homework: "Ek ödev",
  review: "Yanlış soru tekrarı",
};
export const OUTCOME_EVENT: Record<string, string> = {
  opened: "Dosya açıldı",
  work: "Çalışma",
  question_linked: "Yanlış soru bağlandı",
  check: "Kontrol testi",
  resolved: "Giderildi olarak işaretlendi",
  reopened: "Yeniden açıldı",
  reopened_by_exam: "Yeni denemede yine düşük çıktı; yeniden açıldı",
  exam_result: "Yeni deneme sonucu",
};
