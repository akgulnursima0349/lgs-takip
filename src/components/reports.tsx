"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { loadAssignmentsBetween, loadExams, loadLessons, loadOutcomeFiles, loadWrongQuestions } from "@/lib/data";
import { sb } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import { WQ_REASONS, type ExamOutcome, type Profile, type WqReason } from "@/lib/types";
import { FOLLOW_UP_LABEL, followUp, normOutcome } from "@/modules/exams/followup";
import { addDays, formatDate, todayIstanbul } from "@/modules/planning/dates";
import { useBase } from "./base";
import { ErrorNote, Loading, PageTitle, Section, SubjectDot, minutesText } from "./ui";

async function loadAllOutcomes() {
  const r = await sb().from("exam_outcomes").select("exam_id, subject_code, text, questions, correct, success_pct, is_consistent");
  if (r.error) throw new Error(r.error.message);
  return r.data as Pick<ExamOutcome, "exam_id" | "subject_code" | "text" | "questions" | "correct" | "success_pct" | "is_consistent">[];
}

function Bar({ value, max, color = "var(--color-iris)" }: { value: number; max: number; color?: string }) {
  return <span className="block h-2 overflow-hidden rounded-full bg-sky"><span className="block h-full rounded-full" style={{ width: `${max ? (value / max) * 100 : 0}%`, background: color }} /></span>;
}

export function Reports({ viewer }: { viewer: Profile }) {
  const { subject, subjects, person, settings } = useBase();
  const today = todayIstanbul();
  const from28 = addDays(today, -27);
  const q = useLoad(async () => {
    const [wq, ex, of, lessons, outcomes, work] = await Promise.all([
      loadWrongQuestions(), loadExams(), loadOutcomeFiles(), loadLessons(200), loadAllOutcomes(), loadAssignmentsBetween(from28, today),
    ]);
    return { wq, ex, of, lessons, outcomes, work };
  }, []);
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const threshold = settings.mastery_threshold;

  const r = useMemo(() => {
    if (!q.data) return null;
    const { wq, ex, of, lessons, outcomes, work } = q.data;
    const inSubject = (code: string) => !subjectFilter || code === subjectFilter;
    const qs = wq.questions.filter((w) => inSubject(w.subject_code));
    const photoIds = new Set(wq.photoKinds.filter((p) => p.kind === "question").map((p) => p.wrong_question_id));

    const perExam = ex.exams.map((e) => {
      const list = qs.filter((w) => w.exam_id === e.id);
      return {
        exam: e, total: list.length, photo: list.filter((w) => photoIds.has(w.id)).length,
        asked: list.filter((w) => !["new", "ready"].includes(w.status)).length,
        learned: list.filter((w) => ["mastered", "retained"].includes(w.status)).length,
        status: followUp(list.map((w) => w.status)),
      };
    }).filter((x) => x.total > 0);

    const reasons = new Map<WqReason, number>();
    for (const w of qs) { const k = w.teacher_reason ?? w.student_reason; if (k) reasons.set(k, (reasons.get(k) ?? 0) + 1); }
    const reasonList = [...reasons.entries()].sort((a, b) => b[1] - a[1]);
    const unknownReason = qs.filter((w) => !w.teacher_reason && !w.student_reason).length;

    // Tekrarlayan eksikler: en az iki denemede eşik altında kalan kazanımlar
    const groups = new Map<string, { subject: string; text: string; exams: Set<string>; worst: number }>();
    for (const o of outcomes) {
      if (!inSubject(o.subject_code) || o.success_pct === null || !o.is_consistent || Number(o.success_pct) >= threshold) continue;
      const key = `${o.subject_code}|${normOutcome(o.text)}`;
      const g = groups.get(key) ?? { subject: o.subject_code, text: o.text, exams: new Set(), worst: 100 };
      g.exams.add(o.exam_id); g.worst = Math.min(g.worst, Number(o.success_pct));
      groups.set(key, g);
    }
    const repeating = [...groups.values()].filter((g) => g.exams.size >= 2).sort((a, b) => b.exams.size - a.exams.size || a.worst - b.worst);

    const files = of.files.filter((f) => inSubject(f.subject_code));
    const fileProgress = files.map((f) => {
      const cs = of.checks.filter((c) => c.outcome_file_id === f.id);
      const last = cs[cs.length - 1];
      return { f, before: f.baseline_pct === null ? null : Number(f.baseline_pct), after: last ? Math.round((last.correct * 100) / last.question_count) : null };
    }).filter((x) => x.before !== null && x.after !== null);

    const recentLessons = lessons.lessons.filter((l) => inSubject(l.subject_code) && l.lesson_date >= from28);
    const byTeacher = new Map<string, { count: number; minutes: number }>();
    for (const l of recentLessons) { const t = byTeacher.get(l.teacher_id) ?? { count: 0, minutes: 0 }; t.count++; t.minutes += l.duration_minutes; byTeacher.set(l.teacher_id, t); }

    const amap = new Map(work.assignments.map((a) => [a.id, a]));
    const taskBySubject = new Map<string, { total: number; done: number; notFinished: number }>();
    for (const t of work.tasks) {
      if (t.planned_date > today) continue;
      const code = amap.get(t.assignment_id)?.subject_code;
      if (!code || !inSubject(code)) continue;
      const x = taskBySubject.get(code) ?? { total: 0, done: 0, notFinished: 0 };
      x.total++; if (t.status === "done") x.done++; if (t.status === "not_finished") x.notFinished++;
      taskBySubject.set(code, x);
    }
    return { perExam, reasonList, unknownReason, repeating, files, fileProgress, byTeacher, taskBySubject, qs };
  }, [q.data, subjectFilter, threshold, from28, today]);

  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!r) return <Loading />;
  const maxReason = Math.max(1, ...r.reasonList.map((x) => x[1]));

  return (
    <div className="max-w-4xl">
      <PageTitle title="Raporlar" sub={viewer.role === "teacher" ? "Branşınızdaki çalışmaların özeti." : "Deneme sonrası çalışmaların, yanlış soruların ve kazanım çalışmalarının özeti."} />
      <div className="mb-6 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setSubjectFilter(null)} className={`rounded-full px-3 py-1 text-sm font-bold ${!subjectFilter ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>Bütün dersler</button>
        {subjects.map((s) => (
          <button key={s.code} type="button" onClick={() => setSubjectFilter(s.code)} className={`rounded-full px-3 py-1 text-sm font-bold ${subjectFilter === s.code ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>{s.label}</button>
        ))}
      </div>

      <Section title="Deneme sonrası takip">
        {r.perExam.length === 0 ? <p className="text-mist">Yanlış sorusu kayıtlı deneme yok.</p> : (
          <div className="panel overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-mist"><tr className="border-b border-line">
                <th className="px-4 py-2 font-bold">Deneme</th><th className="px-2 font-bold">Yanlış/boş</th><th className="px-2 font-bold">Fotoğraflı</th><th className="px-2 font-bold">Öğretmene giden</th><th className="px-2 font-bold">Öğrenilen</th><th className="px-4 font-bold">Durum</th>
              </tr></thead>
              <tbody>
                {r.perExam.map((x) => (
                  <tr key={x.exam.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5"><Link href={`/panel/sorular/?deneme=${x.exam.id}`} className="font-bold hover:text-iris">{x.exam.title}</Link><span className="block text-mist">{formatDate(x.exam.exam_date)}</span></td>
                    <td className="num px-2">{x.total}</td><td className="num px-2">{x.photo}</td><td className="num px-2">{x.asked}</td><td className="num px-2 text-mint">{x.learned}</td>
                    <td className="px-4">{FOLLOW_UP_LABEL[x.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-x-10 md:grid-cols-2">
        <Section title="Hata nedenleri">
          {r.reasonList.length === 0 ? <p className="text-mist">Henüz hata nedeni seçilmedi.</p> : (
            <ul className="space-y-2.5">
              {r.reasonList.map(([k, n]) => (
                <li key={k}><div className="mb-1 flex justify-between text-sm"><span>{WQ_REASONS[k]}</span><span className="num font-semibold">{n}</span></div><Bar value={n} max={maxReason} /></li>
              ))}
            </ul>
          )}
          <p className="hint mt-3">Öğretmenin belirlediği neden, yoksa öğrencinin seçtiği. {r.unknownReason} soruda neden seçilmedi; bunlar “konu eksikliği” sayılmaz.</p>
        </Section>

        <Section title="Tekrarlayan eksikler">
          {r.repeating.length === 0 ? <p className="text-mist">İki ya da daha fazla denemede eşiğin altında kalan kazanım yok.</p> : (
            <ul className="space-y-2">
              {r.repeating.slice(0, 10).map((g) => (
                <li key={g.subject + g.text} className="flex items-start gap-2 text-sm"><SubjectDot color={subject(g.subject).color} className="mt-1.5" />
                  <span className="flex-1">{g.text}</span><span className="shrink-0 text-mist">{g.exams.size} deneme, en düşük %{Math.round(g.worst)}</span></li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Kazanım dosyaları">
          <p className="mb-2 text-sm">{r.files.filter((f) => f.status !== "resolved").length} devam ediyor, {r.files.filter((f) => f.status === "resolved").length} giderildi, {r.files.filter((f) => f.status === "reopened").length} yeniden açıldı.</p>
          {r.fileProgress.length > 0 && (
            <ul className="space-y-1.5 text-sm">
              {r.fileProgress.slice(0, 8).map(({ f, before, after }) => (
                <li key={f.id} className="flex justify-between gap-3"><Link href={`/panel/kazanim/?id=${f.id}`} className="truncate hover:text-iris">{f.outcome_text}</Link><span className="num shrink-0 text-mist">%{before} → %{after}</span></li>
              ))}
            </ul>
          )}
          <p className="hint mt-3">Başlangıç: denemedeki başarı; sonraki: son kontrol testi. Farklı soru setleri karşılaştırıldığı için yön gösterir, kesin ölçüm değildir.</p>
        </Section>

        <Section title="Son 4 hafta">
          <ul className="space-y-2 text-sm">
            {[...r.taskBySubject.entries()].map(([code, x]) => (
              <li key={code}><div className="mb-1 flex justify-between"><span className="flex items-center gap-2"><SubjectDot color={subject(code).color} />{subject(code).label} ödevleri</span><span className="num">{x.done}/{x.total}{x.notFinished ? `, ${x.notFinished} bitirilemedi` : ""}</span></div><Bar value={x.done} max={x.total} color={subject(code).color} /></li>
            ))}
            {r.taskBySubject.size === 0 && <li className="text-mist">Son 4 haftada geçmiş tarihli görev yok.</li>}
          </ul>
          <ul className="mt-4 space-y-1 text-sm">
            {[...r.byTeacher.entries()].map(([t, x]) => <li key={t}>{person(t)}: {x.count} özel ders, {minutesText(x.minutes)}</li>)}
            {r.byTeacher.size === 0 && <li className="text-mist">Son 4 haftada ders kaydı yok.</li>}
          </ul>
        </Section>
      </div>
      <p className="hint">Özel ders ve ödevlerle net değişimi arasındaki ilişki kesin bir neden-sonuç ilişkisi değildir; birçok etken birlikte rol oynar.</p>
    </div>
  );
}
