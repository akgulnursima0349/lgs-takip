"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  deleteLesson, loadExams, loadLesson, loadLessons, loadOutcomeFiles, loadPendingReplan, loadWrongQuestions, saveLesson,
} from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import { REASONS, WQ_STATUS_ADULT, type Lesson, type LessonItem, type Profile } from "@/lib/types";
import { formatDate, todayIstanbul } from "@/modules/planning/dates";
import { useBase } from "./base";
import { OutcomeBadge, myTeacherSubjects } from "./outcomes";
import { Empty, ErrorNote, Field, Loading, Notice, PageTitle, Section, SubjectDot } from "./ui";

export function LessonList({ viewer }: { viewer: Profile }) {
  const { subject, person, teacherSubjects } = useBase();
  const q = useLoad(() => loadLessons(), []);
  const isTeacher = viewer.role === "teacher";
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { lessons, items } = q.data;
  const canAdd = isTeacher && myTeacherSubjects(viewer, teacherSubjects).length > 0;
  return (
    <div className="max-w-3xl">
      <PageTitle title="Özel ders kayıtları"
        sub={isTeacher ? "Dersten önce hazırlık özetine bakın, dersten sonra neyin çalışıldığını kaydedin. Kayıtlar kazanım dosyalarına yansır." : "Öğretmenlerin özel ders sonrası kayıtları."}
        action={canAdd ? <Link href="/panel/ders-kaydi/" className="btn btn-primary"><Plus size={18} />Ders kaydı</Link> : undefined} />
      {lessons.length === 0 ? <Empty>Henüz ders kaydı yok.</Empty> : (
        <ul className="space-y-3">
          {lessons.map((l) => <LessonCard key={l.id} lesson={l} items={items.filter((i) => i.lesson_id === l.id)} editable={l.teacher_id === viewer.id}
            subjectLabel={subject(l.subject_code).label} color={subject(l.subject_code).color} teacherName={person(l.teacher_id)} />)}
        </ul>
      )}
    </div>
  );
}

function LessonCard({ lesson: l, items, editable, subjectLabel, color, teacherName }: {
  lesson: Lesson; items: LessonItem[]; editable: boolean; subjectLabel: string; color: string; teacherName: string;
}) {
  const qs = items.filter((i) => i.wrong_question_id).length;
  const fs = items.filter((i) => i.outcome_file_id).length;
  return (
    <li className="panel px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="flex items-center gap-2 font-bold"><SubjectDot color={color} />{subjectLabel}, {formatDate(l.lesson_date, true)}</p>
        <span className="text-sm text-mist">{teacherName}, {l.duration_minutes} dk</span>
      </div>
      <p className="mt-2 whitespace-pre-line">{l.topics}</p>
      {l.family_note && <p className="mt-2 rounded-xl bg-sky px-3 py-2 text-sm">Aileye not: {l.family_note}</p>}
      {(qs > 0 || fs > 0) && <p className="mt-2 text-sm text-mist">{[qs ? `${qs} yanlış soru incelendi` : null, fs ? `${fs} kazanım çalışıldı` : null].filter(Boolean).join(", ")}</p>}
      {editable && <Link href={`/panel/ders-kaydi/?id=${l.id}`} className="btn btn-ghost btn-sm mt-1 -ml-2">Düzenle</Link>}
    </li>
  );
}

export function LessonForm({ id, viewer }: { id: string | null; viewer: Profile }) {
  const { subjects, teacherSubjects, subject } = useBase();
  const router = useRouter();
  const today = todayIstanbul();
  const mine = myTeacherSubjects(viewer, teacherSubjects);
  const q = useLoad(async () => {
    const [existing, wq, of, ex, replan] = await Promise.all([
      id ? loadLesson(id) : Promise.resolve(null), loadWrongQuestions(), loadOutcomeFiles(), loadExams(), loadPendingReplan(today),
    ]);
    return { existing, wq, of, ex, replan };
  }, [id]);
  if (viewer.role !== "teacher") return <Notice tone="warn">Ders kaydını yalnızca öğretmenler girer.</Notice>;
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  if (q.data.existing && q.data.existing.lesson.teacher_id !== viewer.id) return <Notice tone="warn">Yalnızca kendi ders kaydınızı düzenleyebilirsiniz.</Notice>;
  if (mine.length === 0) return <Notice tone="warn">Size atanmış bir ders yok.</Notice>;
  return <LessonFormInner data={q.data} mine={subjects.filter((s) => mine.includes(s.code))} subjectFn={subject} viewer={viewer} today={today} onDone={(lid) => router.replace(`/panel/dersler/?kayit=${lid}`)} />;
}

type FormData = {
  existing: { lesson: Lesson; items: LessonItem[] } | null;
  wq: Awaited<ReturnType<typeof loadWrongQuestions>>;
  of: Awaited<ReturnType<typeof loadOutcomeFiles>>;
  ex: Awaited<ReturnType<typeof loadExams>>;
  replan: Awaited<ReturnType<typeof loadPendingReplan>>;
};

function LessonFormInner({ data, mine, subjectFn, viewer, today, onDone }: {
  data: FormData; mine: { code: string; label: string }[]; subjectFn: ReturnType<typeof useBase>["subject"];
  viewer: Profile; today: string; onDone: (id: string) => void;
}) {
  const e = data.existing;
  const [subjectCode, setSubjectCode] = useState(e?.lesson.subject_code ?? mine[0]!.code);
  const [date, setDate] = useState(e?.lesson.lesson_date ?? today);
  const [duration, setDuration] = useState(String(e?.lesson.duration_minutes ?? 60));
  const [topics, setTopics] = useState(e?.lesson.topics ?? "");
  const [familyNote, setFamilyNote] = useState(e?.lesson.family_note ?? "");
  const [wqIds, setWqIds] = useState<string[]>(e?.items.filter((i) => i.wrong_question_id).map((i) => i.wrong_question_id!) ?? []);
  const [ofIds, setOfIds] = useState<string[]>(e?.items.filter((i) => i.outcome_file_id).map((i) => i.outcome_file_id!) ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = subjectFn(subjectCode);

  const prep = useMemo(() => {
    const latest = data.ex.exams[0];
    const res = latest ? data.ex.results.find((r) => r.exam_id === latest.id && r.subject_code === subjectCode) : undefined;
    const qs = data.wq.questions.filter((w) => w.subject_code === subjectCode);
    const open = qs.filter((w) => !["mastered", "retained", "dismissed"].includes(w.status));
    const files = data.of.files.filter((f) => f.subject_code === subjectCode && f.status !== "resolved");
    const amap = new Map(data.replan.assignments.map((a) => [a.id, a]));
    const unfinished = data.replan.tasks.filter((t) => amap.get(t.assignment_id)?.teacher_id === viewer.id && amap.get(t.assignment_id)?.subject_code === subjectCode);
    return { latest, res, open, files, unfinished, amap };
  }, [data, subjectCode, viewer.id]);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function save() {
    setError(null);
    if (!topics.trim()) return setError("Derste neler çalışıldığını yazın.");
    const d = Number(duration);
    if (!d || d < 15 || d > 300) return setError("Süre 15–300 dakika olmalı.");
    setBusy(true);
    try {
      const lid = await saveLesson({
        id: e?.lesson.id, subject_code: subjectCode, lesson_date: date, duration_minutes: d, topics, family_note: familyNote,
        wrong_question_ids: wqIds.filter((x) => data.wq.questions.find((w) => w.id === x)?.subject_code === subjectCode),
        outcome_file_ids: ofIds.filter((x) => data.of.files.find((f) => f.id === x)?.subject_code === subjectCode),
      });
      onDone(lid);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  async function remove() {
    if (!e || !confirm("Ders kaydı silinsin mi?")) return;
    try { await deleteLesson(e.lesson.id); onDone(""); } catch (err) { setError(errorText(err)); }
  }

  return (
    <div className="max-w-3xl">
      <Link href="/panel/dersler/" className="btn btn-ghost btn-sm -ml-2 mb-3">Ders kayıtlarına dön</Link>
      <PageTitle title={e ? "Ders kaydını düzenle" : "Ders kaydı"} />

      <Section title="Ders hazırlığı" aside={<span className="text-sm text-mist">{s.label}</span>}>
        <div className="panel grid gap-4 px-5 py-4 sm:grid-cols-2">
          <div>
            <p className="text-sm text-mist">Son deneme</p>
            {prep.latest ? <p><b>{prep.latest.title}</b>{prep.res ? `: ${prep.res.correct} D, ${prep.res.wrong} Y, ${prep.res.blank} B, ${Number(prep.res.net).toLocaleString("tr-TR")} net` : ""}</p> : <p className="text-mist">Deneme yok.</p>}
          </div>
          <div>
            <p className="text-sm text-mist">Bekleyen yanlış sorular</p>
            <p>{prep.open.length ? `${prep.open.filter((w) => w.status === "asked").length} inceleme, ${prep.open.filter((w) => w.status === "resolved").length} kontrol bekliyor; ${prep.open.length} açık soru` : "Bekleyen soru yok."}</p>
          </div>
          <div>
            <p className="text-sm text-mist">Açık kazanım dosyaları</p>
            <p>{prep.files.length ? prep.files.map((f) => f.outcome_text).slice(0, 3).join("; ") + (prep.files.length > 3 ? ` ve ${prep.files.length - 3} tane daha` : "") : "Açık dosya yok."}</p>
          </div>
          <div>
            <p className="text-sm text-mist">Tamamlanmamış ödev günleri</p>
            <p>{prep.unfinished.length ? prep.unfinished.slice(0, 3).map((t) => `${prep.amap.get(t.assignment_id)?.title} (${formatDate(t.planned_date)}${t.not_finished_reason ? `, ${REASONS[t.not_finished_reason].toLocaleLowerCase("tr-TR")}` : ""})`).join("; ") : "Yok."}</p>
          </div>
        </div>
      </Section>

      <Section title="Ders sonrası">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {mine.length > 1 && <Field label="Ders"><select className="field" value={subjectCode} onChange={(ev) => setSubjectCode(ev.target.value)}>
              {mine.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select></Field>}
            <Field label="Tarih"><input className="field" type="date" max={today} value={date} onChange={(ev) => setDate(ev.target.value)} /></Field>
            <Field label="Süre (dk)"><input className="field" inputMode="numeric" value={duration} onChange={(ev) => setDuration(ev.target.value.replace(/\D/g, ""))} /></Field>
          </div>
          <Field label="Derste neler çalışıldı?"><textarea className="field min-h-24" maxLength={1000} value={topics} onChange={(ev) => setTopics(ev.target.value)} /></Field>
          <Field label="Aileye not" hint="İsteğe bağlı; veliler ve öğrenci görür."><textarea className="field min-h-16" maxLength={1000} value={familyNote} onChange={(ev) => setFamilyNote(ev.target.value)} /></Field>

          {prep.open.length + data.wq.questions.filter((w) => w.subject_code === subjectCode && wqIds.includes(w.id) && !prep.open.includes(w)).length > 0 && (
            <fieldset>
              <legend className="label">Derste incelenen yanlış sorular</legend>
              <div className="panel max-h-64 divide-y divide-line overflow-y-auto">
                {data.wq.questions.filter((w) => w.subject_code === subjectCode && (prep.open.includes(w) || wqIds.includes(w.id))).map((w) => (
                  <label key={w.id} className="flex cursor-pointer items-center gap-3 px-4 py-2">
                    <input type="checkbox" className="size-4 accent-iris" checked={wqIds.includes(w.id)} onChange={() => toggle(wqIds, setWqIds, w.id)} />
                    <span className="flex-1">{w.question_no ? `${s.label} ${w.question_no}. soru` : w.source_note ?? "Soru"}</span>
                    <span className="text-sm text-mist">{WQ_STATUS_ADULT[w.status]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {prep.files.length > 0 && (
            <fieldset>
              <legend className="label">Derste çalışılan kazanımlar</legend>
              <div className="panel divide-y divide-line">
                {prep.files.map((f) => (
                  <label key={f.id} className="flex cursor-pointer items-center gap-3 px-4 py-2">
                    <input type="checkbox" className="size-4 accent-iris" checked={ofIds.includes(f.id)} onChange={() => toggle(ofIds, setOfIds, f.id)} />
                    <span className="flex-1">{f.outcome_text}</span>
                    <OutcomeBadge status={f.status} />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Kaydediliyor…" : "Ders kaydını kaydet"}</button>
            {e && <button type="button" className="btn btn-ghost text-error" onClick={() => void remove()}>Sil</button>}
          </div>
        </div>
      </Section>
    </div>
  );
}
