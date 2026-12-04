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
