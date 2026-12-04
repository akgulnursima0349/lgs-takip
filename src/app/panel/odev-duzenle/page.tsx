"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, Wand2 } from "lucide-react";
import { useBase } from "@/components/base";
import { ErrorNote, Field, Loading, Notice, PageTitle, Section, minutesText } from "@/components/ui";
import { WeekLoad } from "@/components/week-load";
import { loadAssignment, loadAssignmentsBetween, saveAssignment, type TaskInput } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PRIORITY, type Assignment, type Task } from "@/lib/types";
import { addDays, dateRange, dayShort, formatDate, todayIstanbul } from "@/modules/planning/dates";
import { distribute, suggestions } from "@/modules/planning/distribute";
import { capacityFor, dayLoads } from "@/modules/planning/load";

function Inner() {
  const id = useSearchParams().get("id");
  const { profile } = useSession();
  const today = todayIstanbul();
  const existing = useLoad(async () => (id ? loadAssignment(id) : null), [id]);
  if (profile!.role !== "teacher") return <Notice tone="warn">Ödevleri yalnızca öğretmenler oluşturabilir.</Notice>;
  if (id && existing.error) return <ErrorNote>{existing.error}</ErrorNote>;
  if (id && !existing.data) return <Loading />;
  if (existing.data && existing.data.assignment.teacher_id !== profile!.id) return <Notice tone="warn">Yalnızca kendi ödevinizi düzenleyebilirsiniz.</Notice>;
  return <AssignmentForm today={today} initial={existing.data?.assignment ?? null} initialTasks={existing.data?.tasks ?? []} />;
}

function AssignmentForm({ today, initial, initialTasks }: { today: string; initial: Assignment | null; initialTasks: Task[] }) {
  const { profile } = useSession();
  const { subjects, teacherSubjects, capacity, settings, subject } = useBase();
  const router = useRouter();
  const mySubjects = subjects.filter((s) => teacherSubjects.some((t) => t.teacher_id === profile!.id && t.subject_code === s.code));

  const [subjectCode, setSubjectCode] = useState(initial?.subject_code ?? mySubjects[0]?.code ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [source, setSource] = useState(initial?.source ?? "");
  const [questions, setQuestions] = useState(initial?.question_count?.toString() ?? "");
  const [minutes, setMinutes] = useState(initial ? String(initialTasks.filter((t) => t.status !== "done").reduce((a, t) => a + t.estimated_minutes, 0) || initial.estimated_minutes) : "");
  const [minutesTouched, setMinutesTouched] = useState(!!initial);
  const [due, setDue] = useState(initial?.due_date ?? addDays(today, 7));
  const [priority, setPriority] = useState<Assignment["priority"]>(initial?.priority ?? "normal");
  const doneTasks = initialTasks.filter((t) => t.status === "done");
  const [tasks, setTasks] = useState<TaskInput[]>(initialTasks.filter((t) => t.status !== "done" && t.planned_date >= today)
    .map((t) => ({ planned_date: t.planned_date, question_count: t.question_count, estimated_minutes: t.estimated_minutes })));
  const [manual, setManual] = useState(!!initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const s = subject(subjectCode);
  const qNum = questions.trim() ? Math.max(0, Math.floor(Number(questions))) : null;
  const autoMinutes = qNum ? qNum * s.minutes_per_question : 0;
  const totalMinutes = minutesTouched ? Number(minutes) || 0 : autoMinutes;

  const rangeEnd = due > addDays(today, 6) ? due : addDays(today, 6);
  const others = useLoad(() => loadAssignmentsBetween(today, rangeEnd), [rangeEnd]);
  const otherTasks = useMemo(() => {
    const amap = new Map((others.data?.assignments ?? []).map((a) => [a.id, a]));
    return (others.data?.tasks ?? []).filter((t) => t.assignment_id !== initial?.id)
      .map((t) => ({ ...t, subject_code: amap.get(t.assignment_id)?.subject_code ?? "" }));
  }, [others.data, initial?.id]);
  const existingLoad = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of otherTasks) m[t.planned_date] = (m[t.planned_date] ?? 0) + t.estimated_minutes;
    return m;
  }, [otherTasks]);

  // Ödev bilgileri değiştikçe, öğretmen görevleri elle düzenlemediyse otomatik yeniden dağıt
  const auto = useMemo(() => (totalMinutes > 0 && due >= today
    ? distribute({ from: today, dueDate: due, questionCount: qNum, totalMinutes, capacity, existingLoad }) : null),
  [today, due, qNum, totalMinutes, capacity, existingLoad]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- elle düzenlenmemişse öneri plana yansır
    if (!manual && auto) setTasks(auto.tasks);
  }, [auto, manual]);

  const preview: Record<string, number> = {};
  for (const t of tasks) preview[t.planned_date] = (preview[t.planned_date] ?? 0) + (Number(t.estimated_minutes) || 0);
  const days = dayLoads(dateRange(today, rangeEnd), otherTasks, capacity);
  const overflowDays = tasks.filter((t) => (existingLoad[t.planned_date] ?? 0) + (preview[t.planned_date] ?? 0) > Math.floor(capacityFor(capacity, t.planned_date).minutes * 0.85)).map((t) => t.planned_date);
  const uniqueOver = [...new Set(overflowDays)];
  const sugg = suggestions({ tasks, overflowDays: uniqueOver, questionCount: qNum, totalMinutes: tasks.reduce((a, t) => a + t.estimated_minutes, 0),
    dueDate: due, from: today, capacity, existingLoad, dayLabel: (d) => `${dayShort(d)} ${formatDate(d)}` });
  const blocked = settings.capacity_mode === "block" && uniqueOver.length > 0;

  const problems: string[] = [];
  for (const t of tasks) {
    if (t.planned_date < today) problems.push(`${formatDate(t.planned_date)} geçmiş bir gün.`);
    if (t.planned_date > due) problems.push(`${formatDate(t.planned_date)} teslim tarihinden sonra.`);
    if (capacityFor(capacity, t.planned_date).is_rest_day) problems.push(`${formatDate(t.planned_date)} dinlenme günü.`);
  }
  if (new Set(tasks.map((t) => t.planned_date)).size !== tasks.length) problems.push("Aynı güne iki parça planlanmış; birleştirin.");

  function apply(sg: (typeof sugg)[number]) {
    setManual(true);
    if (sg.kind === "move") setTasks(tasks.map((t) => (t.planned_date === sg.from ? { ...t, planned_date: sg.to } : t)));
    if (sg.kind === "reduce") { setQuestions(String(sg.newQuestionCount)); setMinutesTouched(false); setManual(false); }
    if (sg.kind === "extend") { setDue(sg.newDueDate); setManual(false); }
  }

  function update(i: number, patch: Partial<TaskInput>) {
    setManual(true);
    setTasks(tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  }

  async function save() {
    setError(null);
    if (!title.trim()) return setError("Ödev başlığını yazın.");
    if (tasks.length === 0 && doneTasks.length === 0) return setError("Ödevi en az bir güne planlayın.");
    if (problems.length) return setError(problems[0]!);
    if (blocked) return setError("Aile ayarlarına göre kapasiteyi aşan gün varken ödev kaydedilemiyor. Önerilerden birini uygulayın.");
    setBusy(true);
    try {
      const newId = await saveAssignment({
        id: initial?.id, subject_code: subjectCode, title, description, source, question_count: qNum, due_date: due, priority,
        tasks: tasks.map((t) => ({ planned_date: t.planned_date, question_count: t.question_count || null, estimated_minutes: Math.max(1, Math.round(Number(t.estimated_minutes))) })),
      });
      router.replace(`/panel/odev/?id=${newId}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (mySubjects.length === 0) return <Notice tone="warn">Size henüz bir ders atanmamış. Yönetici veliden branşınızı eklemesini isteyin.</Notice>;

  return (
    <div>
      <Link href="/panel/odevler/" className="btn btn-ghost btn-sm -ml-2 mb-3">Ödevlere dön</Link>
      <PageTitle title={initial ? "Ödevi düzenle" : "Yeni ödev"} sub="Kaydetmeden önce öğrencinin o günlerdeki toplam yükünü sağda görebilirsiniz." />
      <div className="grid gap-x-10 gap-y-2 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          {mySubjects.length > 1 && (
            <Field label="Ders"><select className="field" value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)}>
              {mySubjects.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
          )}
          <Field label="Başlık"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ör. Üslü ifadeler tekrar testi" /></Field>
          <Field label="Kaynak" hint="İsteğe bağlı: kitap, sayfa aralığı, test numarası."><input className="field" value={source} onChange={(e) => setSource(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Soru sayısı" hint="Okuma/özet ödevinde boş bırakın.">
              <input className="field" inputMode="numeric" value={questions} onChange={(e) => { setQuestions(e.target.value.replace(/\D/g, "")); setManual(false); }} />
            </Field>
            <Field label="Toplam süre (dk)" hint={!minutesTouched && qNum ? `Soru başına ${s.minutes_per_question} dk varsayıldı.` : undefined}>
              <input className="field" inputMode="numeric" value={minutesTouched ? minutes : autoMinutes || ""}
                onChange={(e) => { setMinutes(e.target.value.replace(/\D/g, "")); setMinutesTouched(true); setManual(false); }} />
            </Field>
            <Field label="Teslim tarihi"><input className="field" type="date" min={today} value={due} onChange={(e) => { setDue(e.target.value); setManual(false); }} /></Field>
            <Field label="Öncelik"><select className="field" value={priority} onChange={(e) => setPriority(e.target.value as Assignment["priority"])}>
              {(Object.keys(PRIORITY) as Assignment["priority"][]).map((p) => <option key={p} value={p}>{PRIORITY[p]}</option>)}</select></Field>
          </div>
          <Field label="Açıklama" hint="Öğrenci görevi açtığında görür."><textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>

        <div>
          <Section title="Günlere dağılım" aside={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setManual(false)}><Wand2 size={16} />Otomatik dağıt</button>}>
            {!others.data ? <Loading /> : (
              <div className="panel p-4"><WeekLoad days={days} preview={preview} previewColor={s.color} today={today} /></div>
            )}
            <p className="hint mt-2">Çizgili bölüm bu ödevin ekleyeceği yük. Teslim günü son kontrol için boş bırakılır; dinlenme günleri atlanır.</p>
            {auto?.note && !manual && <div className="mt-3"><Notice tone="warn">{auto.note}</Notice></div>}

            {uniqueOver.length > 0 && (
              <div className="mt-4 rounded-2xl bg-amber-soft px-4 py-3">
                <p className="text-sm text-amber">
                  {uniqueOver.map((d) => `${dayShort(d)} ${formatDate(d)}`).join(", ")} kapasiteyi aşıyor.
                  {settings.capacity_mode === "block" ? " Aile ayarına göre bu hâliyle kaydedilemez." : " Yine de kaydedebilirsiniz; bir öneriyi uygulamak öğrenciye iyi gelir."}
                </p>
                {sugg.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{sugg.map((sg) => (
                  <button key={sg.label} type="button" className="btn btn-quiet btn-sm" onClick={() => apply(sg)}>{sg.label}</button>
                ))}</div>}
              </div>
            )}

            {tasks.length > 0 && (
              <div className="mt-4 grid grid-cols-[1fr_4.5rem_4.5rem_2.25rem] gap-2 text-xs font-bold text-mist">
                <span>Çalışma günü</span><span className="text-center">Soru</span><span className="text-center">Dakika</span><span />
              </div>
            )}
            <ul className="mt-1 space-y-2">
              {doneTasks.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-xl bg-mint-soft px-3 py-2 text-sm text-mint">
                  {formatDate(t.planned_date)}: {t.question_count ? `${t.question_count} soru, ` : ""}{minutesText(t.estimated_minutes)}. Tamamlandı, korunur.
                </li>
              ))}
              {tasks.map((t, i) => (
                <li key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem_2.25rem] items-center gap-2">
                  <input className="field" type="date" min={today} max={due} value={t.planned_date} aria-label="Çalışma günü"
                    onChange={(e) => update(i, { planned_date: e.target.value })} />
                  <input className="field text-center" inputMode="numeric" value={t.question_count ?? ""} aria-label="Soru" placeholder="soru"
                    onChange={(e) => update(i, { question_count: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null })} />
                  <input className="field text-center" inputMode="numeric" value={t.estimated_minutes} aria-label="Dakika"
                    onChange={(e) => update(i, { estimated_minutes: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                  <button type="button" className="btn btn-ghost btn-sm" aria-label="Bu günü çıkar" onClick={() => { setManual(true); setTasks(tasks.filter((_, j) => j !== i)); }}><Trash2 size={16} /></button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between text-sm text-mist">
              <button type="button" className="btn btn-ghost btn-sm -ml-2" onClick={() => {
                setManual(true);
                const used = new Set(tasks.map((t) => t.planned_date));
                const free = dateRange(today, due).find((d) => !used.has(d) && !capacityFor(capacity, d).is_rest_day) ?? today;
                setTasks([...tasks, { planned_date: free, question_count: null, estimated_minutes: 20 }].sort((a, b) => (a.planned_date < b.planned_date ? -1 : 1)));
              }}><Plus size={16} />Gün ekle</button>
              <span>Toplam: {tasks.reduce((a, t) => a + (t.question_count ?? 0), 0) || "–"} soru, {minutesText(tasks.reduce((a, t) => a + t.estimated_minutes, 0))}</span>
            </div>
          </Section>
          {problems.length > 0 && <Notice tone="warn">{problems[0]}</Notice>}
          <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>
          <button type="button" className="btn btn-primary mt-4" disabled={busy || blocked} onClick={() => void save()}>{busy ? "Kaydediliyor…" : initial ? "Değişiklikleri kaydet" : "Ödevi kaydet"}</button>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
