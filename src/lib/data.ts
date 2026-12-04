// Veri erişimi. Okumalar tablolardan (RLS), yazmalar veri tabanı fonksiyonlarından (rpc) yapılır.
import { sb } from "./supabase";
import type {
  Assignment, CapacityRow, CoordinationRequest, Exam, ExamOutcome, ExamResult, Kudos, Profile, Quote,
  Lesson, LessonItem, OutcomeCheck, OutcomeEvent, OutcomeFile,
  Reflection, Settings, Subject, Task, TargetSchool, WqEvent, WqPhoto, WqReview, WrongQuestion,
} from "./types";

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

async function rpc<T = void>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await sb().rpc(name, args);
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

// ── Temel veriler ──
export type Base = {
  profiles: Profile[];
  subjects: Subject[];
  teacherSubjects: { teacher_id: string; subject_code: string }[];
  settings: Settings;
  capacity: CapacityRow[];
};

export async function loadBase(): Promise<Base> {
  const c = sb();
  const [profiles, subjects, teacherSubjects, settings, capacity] = await Promise.all([
    c.from("profiles").select("*").order("display_name"),
    c.from("subjects").select("*").order("sort"),
    c.from("teacher_subjects").select("*"),
    c.from("settings").select("*").single(),
    c.from("study_capacity").select("*").order("weekday"),
  ]);
  return {
    profiles: must(profiles) as Profile[],
    subjects: must(subjects) as Subject[],
    teacherSubjects: must(teacherSubjects) as Base["teacherSubjects"],
    settings: must(settings) as Settings,
    capacity: must(capacity) as CapacityRow[],
  };
}

// ── Ödevler ve görevler ──
export async function loadAssignmentsBetween(from: string, to: string) {
  const c = sb();
  const tasks = must(await c.from("assignment_tasks").select("*").gte("planned_date", from).lte("planned_date", to)) as Task[];
  const ids = [...new Set(tasks.map((t) => t.assignment_id))];
  const assignments = ids.length
    ? (must(await c.from("assignments").select("*").in("id", ids)) as Assignment[])
    : [];
  return { tasks, assignments };
}

export async function loadActiveAssignments(today: string) {
  const c = sb();
  const assignments = must(
    await c.from("assignments").select("*").gte("due_date", today).order("due_date"),
  ) as Assignment[];
  const ids = assignments.map((a) => a.id);
  const tasks = ids.length ? (must(await c.from("assignment_tasks").select("*").in("assignment_id", ids)) as Task[]) : [];
  return { assignments, tasks };
}

export async function loadAssignment(id: string) {
  const c = sb();
  const a = must(await c.from("assignments").select("*").eq("id", id).single()) as Assignment;
  const tasks = must(await c.from("assignment_tasks").select("*").eq("assignment_id", id).order("planned_date")) as Task[];
  return { assignment: a, tasks };
}

/** Görevi tamamlanmamış, tarihi geçmiş veya "bitiremedim" denmiş görevler (yeniden planlanmayı bekleyenler) */
export async function loadPendingReplan(today: string) {
  const c = sb();
  const tasks = must(
    await c.from("assignment_tasks").select("*").or(`status.eq.not_finished,and(status.eq.todo,planned_date.lt.${today})`).order("planned_date"),
  ) as Task[];
  const ids = [...new Set(tasks.map((t) => t.assignment_id))];
  const assignments = ids.length ? (must(await c.from("assignments").select("*").in("id", ids)) as Assignment[]) : [];
  return { tasks, assignments };
}

export async function loadRecentlyFinished(sinceIso: string) {
  const c = sb();
  const tasks = must(await c.from("assignment_tasks").select("*").gte("planned_date", sinceIso)) as Task[];
  return tasks;
}

export type TaskInput = { planned_date: string; question_count: number | null; estimated_minutes: number };
export type AssignmentInput = {
  id?: string; subject_code: string; title: string; description: string; source: string;
  question_count: number | null; due_date: string; priority: Assignment["priority"]; tasks: TaskInput[];
};
export const saveAssignment = (p: AssignmentInput) => rpc<string>("save_assignment", { p });
export const deleteAssignment = (id: string) => rpc("delete_assignment", { p_id: id });
export const checkAssignment = (id: string, checked: boolean, note: string) =>
  rpc("check_assignment", { p_id: id, p_checked: checked, p_note: note });
export const setTaskStatus = (id: string, status: Task["status"], difficulty: Task["difficulty"], reason: Task["not_finished_reason"]) =>
  rpc("set_task_status", { p_task_id: id, p_status: status, p_difficulty: difficulty, p_reason: reason });
export const reorderTasks = (ids: string[]) => rpc("reorder_tasks", { p_ids: ids });

// ── Koordinasyon ──
export async function loadRequests() {
  return must(await sb().from("coordination_requests").select("*").order("created_at", { ascending: false }).limit(100)) as CoordinationRequest[];
}
export const createRequest = (assignmentId: string, kind: CoordinationRequest["kind"], message: string) =>
  rpc<string>("create_request", { p_assignment_id: assignmentId, p_kind: kind, p_message: message });
export const respondRequest = (id: string, status: "accepted" | "declined", response: string) =>
  rpc("respond_request", { p_id: id, p_status: status, p_response: response });
export const withdrawRequest = (id: string) => rpc("withdraw_request", { p_id: id });

// ── Denemeler ──
export async function loadExams() {
  const c = sb();
  const [exams, results] = await Promise.all([
    c.from("exams").select("*").order("exam_date", { ascending: false }),
    c.from("exam_subject_results").select("*"),
  ]);
  return { exams: must(exams) as Exam[], results: must(results) as ExamResult[] };
}
export async function loadExam(id: string) {
  const c = sb();
  const [exam, results, outcomes] = await Promise.all([
    c.from("exams").select("*").eq("id", id).single(),
    c.from("exam_subject_results").select("*").eq("exam_id", id),
    c.from("exam_outcomes").select("*").eq("exam_id", id).order("subject_code").order("row_no"),
  ]);
  return { exam: must(exam) as Exam, results: must(results) as ExamResult[], outcomes: must(outcomes) as ExamOutcome[] };
}
export async function findExamBySha(sha: string) {
  return must(await sb().from("exams").select("*").eq("pdf_sha256", sha).maybeSingle()) as Exam | null;
}
export async function pdfUrl(path: string) {
  const r = await sb().storage.from("exam-pdfs").createSignedUrl(path, 300);
  if (r.error) throw new Error(r.error.message);
  return r.data.signedUrl;
}
export async function uploadPdf(path: string, file: Blob) {
  const r = await sb().storage.from("exam-pdfs").upload(path, file, { contentType: "application/pdf", upsert: false });
  if (r.error && !/already exists|Duplicate/i.test(r.error.message)) throw new Error(r.error.message);
}
export async function removePdf(path: string) {
  await sb().storage.from("exam-pdfs").remove([path]);
}
export const createExam = (p: Record<string, unknown>) => rpc<string>("create_exam", { p });
export const updateExam = (id: string, title: string, publisher: string, date: string) =>
  rpc("update_exam", { p_id: id, p_title: title, p_publisher: publisher, p_exam_date: date });
export const deleteExam = (id: string) => rpc<string>("delete_exam", { p_id: id });

// ── Motivasyon ──
export async function loadTargets() {
  return must(await sb().from("target_schools").select("*").order("is_primary", { ascending: false }).order("sort")) as TargetSchool[];
}
export const saveTarget = (t: { id: string | null; name: string; is_primary: boolean; base: number | null; pct: number | null; note: string }) =>
  rpc<string>("save_target_school", {
    p_id: t.id, p_name: t.name, p_is_primary: t.is_primary, p_base_score: t.base, p_percentile: t.pct, p_note: t.note,
  });
export const deleteTarget = (id: string) => rpc("delete_target_school", { p_id: id });

export async function loadQuotes(all = false) {
  let q = sb().from("quotes").select("*").order("id");
  if (!all) q = q.eq("is_active", true);
  return must(await q) as Quote[];
}
export const saveQuote = (q: { id: number | null; text: string; author: string; tag: Quote["tag"]; is_active: boolean }) =>
  rpc("save_quote", { p_id: q.id, p_text: q.text, p_author: q.author, p_tag: q.tag, p_active: q.is_active });

export async function loadKudos(limit = 20) {
  return must(await sb().from("kudos").select("*").order("created_at", { ascending: false }).limit(limit)) as Kudos[];
}
export const sendKudos = (message: string) => rpc("send_kudos", { p_message: message });
export const markKudosSeen = () => rpc("mark_kudos_seen");

export async function loadReflections() {
  return must(await sb().from("weekly_reflections").select("*").order("week_start", { ascending: false }).limit(12)) as Reflection[];
}
export const saveReflection = (week: string, best: string, change: string, shared: boolean) =>
  rpc("save_reflection", { p_week_start: week, p_best: best, p_change: change, p_shared: shared });

// ── Ayarlar ve hesap ──
export const updateStudentPrefs = (countdown: boolean, quote: boolean) =>
  rpc("update_student_prefs", { p_show_countdown: countdown, p_show_quote: quote });
export const updateSettings = (s: Pick<Settings, "exam_date" | "school_year_start" | "show_rankings_to_student" | "capacity_mode">) =>
  rpc("update_settings", {
    p_exam_date: s.exam_date, p_school_year_start: s.school_year_start,
    p_show_rankings_to_student: s.show_rankings_to_student, p_capacity_mode: s.capacity_mode,
  });
export const saveCapacity = (rows: CapacityRow[]) => rpc("save_capacity", { p_rows: rows });
export const markPasswordChanged = () => rpc("mark_password_changed");
export const ackPrivacy = () => rpc("ack_privacy");

/** Hesap işlemleri (yalnızca yönetici veli): Edge Function "accounts" */
export async function accountAction<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const r = await sb().functions.invoke("accounts", { body });
  if (r.error) {
    let msg = r.error.message;
    try {
      const ctx = (r.error as { context?: Response }).context;
      if (ctx) msg = ((await ctx.json()) as { error?: string }).error ?? msg;
    } catch { /* gövde okunamadı */ }
    throw new Error(msg);
  }
  return r.data as T;
}

// ── Yanlış sorular ──

export async function loadWrongQuestions() {
  const c = sb();
  const [qs, photos, reviews] = await Promise.all([
    c.from("wrong_questions").select("*").order("created_at", { ascending: false }),
    c.from("wrong_question_photos").select("id, wrong_question_id, kind"),
    c.from("wrong_question_reviews").select("*").eq("status", "pending"),
  ]);
  return {
    questions: must(qs) as WrongQuestion[],
    photoKinds: must(photos) as Pick<WqPhoto, "id" | "wrong_question_id" | "kind">[],
    reviews: must(reviews) as WqReview[],
  };
}

export async function loadWrongQuestion(id: string) {
  const c = sb();
  const [q, photos, events, reviews] = await Promise.all([
    c.from("wrong_questions").select("*").eq("id", id).single(),
    c.from("wrong_question_photos").select("*").eq("wrong_question_id", id).order("created_at"),
    c.from("wrong_question_events").select("*").eq("wrong_question_id", id).order("created_at"),
    c.from("wrong_question_reviews").select("*").eq("wrong_question_id", id).order("step"),
  ]);
  return {
    question: must(q) as WrongQuestion,
    photos: must(photos) as WqPhoto[],
    events: must(events) as WqEvent[],
    reviews: must(reviews) as WqReview[],
  };
}

export async function loadDueReviews(today: string) {
  const c = sb();
  const reviews = must(await c.from("wrong_question_reviews").select("*").eq("status", "pending").lte("due_date", today).order("due_date")) as WqReview[];
  const ids = [...new Set(reviews.map((r) => r.wrong_question_id))];
  const questions = ids.length ? (must(await c.from("wrong_questions").select("*").in("id", ids)) as WrongQuestion[]) : [];
  return { reviews, questions };
}

export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const r = await sb().storage.from("question-photos").createSignedUrls(paths, 600);
  if (r.error) throw new Error(r.error.message);
  const out: Record<string, string> = {};
  for (const x of r.data) if (x.path && x.signedUrl) out[x.path] = x.signedUrl;
  return out;
}

/** Fotoğrafı yükler ve soruya bağlar; bağlama başarısız olursa dosya silinir */
export async function addWqPhoto(wqId: string, kind: WqPhoto["kind"], blob: Blob) {
  const path = `wq/${wqId}/${crypto.randomUUID()}.jpg`;
  const up = await sb().storage.from("question-photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw new Error(up.error.message);
  try {
    await rpc("wq_add_photo", { p_wq: wqId, p_kind: kind, p_path: path });
  } catch (e) {
    await sb().storage.from("question-photos").remove([path]);
    throw e;
  }
}
export async function removeWqPhoto(photoId: string) {
  const path = await rpc<string>("wq_remove_photo", { p_photo: photoId });
  if (path) await sb().storage.from("question-photos").remove([path]);
}
export const wqCreateManual = (subject: string, note: string, examId: string | null, questionNo: number | null) =>
  rpc<string>("wq_create_manual", { p_subject: subject, p_source_note: note, p_exam_id: examId, p_question_no: questionNo });
export const wqSetStudentReason = (id: string, reason: string | null, note: string) =>
  rpc("wq_set_student_reason", { p_wq: id, p_reason: reason, p_note: note });
export const wqAskHelp = (id: string, note: string) => rpc("wq_ask_help", { p_wq: id, p_note: note });
export const wqSubmitResolve = (id: string, note: string) => rpc("wq_submit_resolve", { p_wq: id, p_note: note });
export const wqReviewResult = (reviewId: string, ok: boolean) => rpc("wq_review_result", { p_review: reviewId, p_ok: ok });
export const wqTeacherUpdate = (id: string, explanation: string, url: string, reason: string | null, outcome: string, requestResolve: boolean) =>
  rpc("wq_teacher_update", { p_wq: id, p_explanation: explanation, p_resource_url: url, p_teacher_reason: reason, p_outcome: outcome, p_request_resolve: requestResolve });
export const wqApprove = (id: string) => rpc("wq_approve", { p_wq: id });
export const wqReturn = (id: string, note: string) => rpc("wq_return", { p_wq: id, p_note: note });
export const wqDismiss = (id: string, reason: string) => rpc("wq_dismiss", { p_wq: id, p_reason: reason });
export const wqReopen = (id: string) => rpc("wq_reopen", { p_wq: id });

/** Ağacı büyüten emek sayıları (yalnızca artar) */
export async function loadEffort() {
  const c = sb();
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const r = await q;
    if (r.error) throw new Error(r.error.message);
    return r.count ?? 0;
  };
  // Bir sayım başarısız olursa ana sayfa yine açılsın; ağaç o kalemi sıfır sayar
  const safe = (p: Promise<number>) => p.catch(() => 0);
  const [doneTasks, learnedQuestions, reflections] = await Promise.all([
    safe(count(c.from("assignment_tasks").select("id", { count: "exact", head: true }).eq("status", "done"))),
    safe(count(c.from("wrong_questions").select("id", { count: "exact", head: true }).in("status", ["mastered", "retained"]))),
    safe(count(c.from("weekly_reflections").select("week_start", { count: "exact", head: true }))),
  ]);
  return { doneTasks, learnedQuestions, reflections };
}

// ── Kazanım dosyaları ──
export async function loadOutcomeFiles() {
  const c = sb();
  const [files, checks, links] = await Promise.all([
    c.from("outcome_files").select("*").order("updated_at", { ascending: false }),
    c.from("outcome_checks").select("*").order("check_date"),
    c.from("wrong_questions").select("id, outcome_file_id, status").not("outcome_file_id", "is", null),
  ]);
  return {
    files: must(files) as OutcomeFile[],
    checks: must(checks) as OutcomeCheck[],
    links: must(links) as Pick<WrongQuestion, "id" | "outcome_file_id" | "status">[],
  };
}
export async function loadOutcomeFile(id: string) {
  const c = sb();
  const [file, events, checks, questions, items] = await Promise.all([
    c.from("outcome_files").select("*").eq("id", id).single(),
    c.from("outcome_file_events").select("*").eq("outcome_file_id", id).order("created_at"),
    c.from("outcome_checks").select("*").eq("outcome_file_id", id).order("check_date"),
    c.from("wrong_questions").select("*").eq("outcome_file_id", id),
    c.from("lesson_items").select("lesson_id").eq("outcome_file_id", id),
  ]);
  const lessonIds = (must(items) as { lesson_id: string }[]).map((x) => x.lesson_id);
  const lessons = lessonIds.length ? (must(await c.from("lessons").select("*").in("id", lessonIds).order("lesson_date")) as Lesson[]) : [];
  return {
    file: must(file) as OutcomeFile, events: must(events) as OutcomeEvent[], checks: must(checks) as OutcomeCheck[],
    questions: must(questions) as WrongQuestion[], lessons,
  };
}
export const ofCreate = (subject: string, outcome: string, examId: string | null, baseline: number | null) =>
  rpc<string>("of_create", { p_subject: subject, p_outcome: outcome, p_source_exam: examId, p_baseline: baseline });
export const ofAddNote = (id: string, kind: string, note: string) => rpc("of_add_note", { p_file: id, p_kind: kind, p_note: note });
export const ofLinkQuestion = (wq: string, file: string | null) => rpc("of_link_question", { p_wq: wq, p_file: file });
export const ofAddCheck = (id: string, date: string, questions: number, correct: number, newQuestions: boolean, note: string) =>
  rpc<string>("of_add_check", { p_file: id, p_date: date, p_questions: questions, p_correct: correct, p_new_questions: newQuestions, p_note: note });
export const ofResolveBlocker = (id: string) => rpc<string | null>("of_resolve_blocker", { p_file: id });
export const ofResolve = (id: string, note: string) => rpc("of_resolve", { p_file: id, p_note: note });
export const ofReopen = (id: string, note: string) => rpc("of_reopen", { p_file: id, p_note: note });
export const updateMasterySettings = (threshold: number, minQuestions: number) =>
  rpc("update_mastery_settings", { p_threshold: threshold, p_min_questions: minQuestions });

// ── Özel ders kayıtları ──
export async function loadLessons(limit = 100) {
  const c = sb();
  const lessons = must(await c.from("lessons").select("*").order("lesson_date", { ascending: false }).limit(limit)) as Lesson[];
  const ids = lessons.map((l) => l.id);
  const items = ids.length ? (must(await c.from("lesson_items").select("*").in("lesson_id", ids)) as LessonItem[]) : [];
  return { lessons, items };
}
export async function loadLesson(id: string) {
  const c = sb();
  const [lesson, items] = await Promise.all([
    c.from("lessons").select("*").eq("id", id).single(),
    c.from("lesson_items").select("*").eq("lesson_id", id),
  ]);
  return { lesson: must(lesson) as Lesson, items: must(items) as LessonItem[] };
}
export type LessonInput = {
  id?: string; subject_code: string; lesson_date: string; duration_minutes: number; topics: string; family_note: string;
  wrong_question_ids: string[]; outcome_file_ids: string[];
};
export const saveLesson = (p: LessonInput) => rpc<string>("lesson_save", { p });
export const deleteLesson = (id: string) => rpc("lesson_delete", { p_id: id });
