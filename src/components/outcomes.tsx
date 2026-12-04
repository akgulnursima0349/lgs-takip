"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import {
  loadExams, loadOutcomeFile, loadOutcomeFiles, ofAddCheck, ofAddNote, ofCreate, ofReopen, ofResolve, ofResolveBlocker,
} from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import {
  OUTCOME_EVENT, OUTCOME_STATUS, OUTCOME_WORK_KIND, WQ_STATUS_ADULT,
  type OutcomeCheck, type OutcomeFile, type OutcomeStatus, type Profile,
} from "@/lib/types";
import { formatDate, todayIstanbul } from "@/modules/planning/dates";
import { useBase } from "./base";
import { Empty, ErrorNote, Field, Loading, Notice, PageTitle, Section, Sheet, SubjectDot, Toggle } from "./ui";

const TONE: Record<OutcomeStatus, string> = {
  open: "bg-sky text-mist",
  working: "bg-iris-soft text-iris",
  checking: "bg-sun-soft text-amber",
  resolved: "bg-mint-soft text-mint",
  reopened: "bg-amber-soft text-amber",
};

export function OutcomeBadge({ status }: { status: OutcomeStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[status]}`}>{OUTCOME_STATUS[status]}</span>;
}

const pct = (c: OutcomeCheck) => Math.round((c.correct * 100) / c.question_count);

export function myTeacherSubjects(viewer: Profile, teacherSubjects: { teacher_id: string; subject_code: string }[]) {
  return teacherSubjects.filter((t) => t.teacher_id === viewer.id).map((t) => t.subject_code);
}

export function OutcomeList({ viewer }: { viewer: Profile }) {
  const { subject, subjects, teacherSubjects, settings } = useBase();
  const q = useLoad(loadOutcomeFiles, []);
  const [adding, setAdding] = useState(false);
  const mine = myTeacherSubjects(viewer, teacherSubjects);
  const isTeacher = viewer.role === "teacher";
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { files, checks, links } = q.data;
  const active = files.filter((f) => f.status !== "resolved");
  const done = files.filter((f) => f.status === "resolved");

  const row = (f: OutcomeFile) => {
    const s = subject(f.subject_code);
    const fc = checks.filter((c) => c.outcome_file_id === f.id);
    const last = fc[fc.length - 1];
    const qs = links.filter((l) => l.outcome_file_id === f.id);
    const learned = qs.filter((l) => l.status === "mastered" || l.status === "retained").length;
    return (
      <li key={f.id}>
        <Link href={`/panel/kazanim/?id=${f.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sky">
          <SubjectDot color={s.color} className="size-3" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{f.outcome_text}</span>
            <span className="block text-sm text-mist">
              {s.label}
              {f.baseline_pct !== null ? `, başlangıç %${Math.round(Number(f.baseline_pct))}` : ""}
              {last ? `, son test %${pct(last)}` : ""}
              {qs.length ? `, ${learned}/${qs.length} soru öğrenildi` : ""}
            </span>
          </span>
          <OutcomeBadge status={f.status} />
          <ChevronRight size={18} className="shrink-0 text-mist" />
        </Link>
      </li>
    );
  };

  return (
    <div>
      <PageTitle title="Kazanım dosyaları"
        sub={`Bir kazanımdaki eksikliğe yapılan bütün çalışma tek dosyada: bağlı sorular, ders kayıtları, notlar ve kontrol testleri. Giderildi kararı için farklı sorularla yapılan bir testte en az ${settings.mastery_min_questions} soruda %${settings.mastery_threshold} başarı gerekir.`}
        action={isTeacher && mine.length ? <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={18} />Yeni dosya</button> : undefined} />
      {files.length === 0 ? (
        <Empty>Henüz kazanım dosyası yok. {isTeacher ? "Deneme sayfasındaki kazanım tablosundan veya bir yanlış sorudan dosya açabilirsiniz." : "Öğretmenler eksik kazanımlar için dosya açtığında burada görünür."}</Empty>
      ) : (
        <>
          <Section title={`Devam edenler (${active.length})`}>
            {active.length ? <ul className="panel divide-y divide-line">{active.map(row)}</ul> : <p className="text-mist">Devam eden dosya yok.</p>}
          </Section>
          {done.length > 0 && <Section title={`Giderilenler (${done.length})`}><ul className="panel divide-y divide-line">{done.map(row)}</ul></Section>}
        </>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Yeni kazanım dosyası">
        <NewOutcome subjects={subjects.filter((s) => mine.includes(s.code)).map((s) => ({ code: s.code, label: s.label }))} />
      </Sheet>
    </div>
  );
}

export function NewOutcome({ subjects, initial }: {
  subjects: { code: string; label: string }[];
  initial?: { subject: string; text: string; examId: string | null; baseline: number | null };
}) {
  const router = useRouter();
  const [subject, setSubject] = useState(initial?.subject ?? subjects[0]?.code ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const [baseline, setBaseline] = useState(initial?.baseline !== null && initial?.baseline !== undefined ? String(Math.round(initial.baseline)) : "");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    if (text.trim().length < 3) return setError("Kazanımı yazın.");
    try {
      const id = await ofCreate(subject, text, initial?.examId ?? null, baseline ? Number(baseline) : null);
      router.push(`/panel/kazanim/?id=${id}`);
    } catch (e) { setError(errorText(e)); }
  }
  return (
    <div className="space-y-4">
      {subjects.length > 1 && <Field label="Ders"><select className="field" value={subject} onChange={(e) => setSubject(e.target.value)}>
        {subjects.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</select></Field>}
      <Field label="Kazanım"><textarea className="field min-h-20" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label="Başlangıç başarısı (%)" hint="İsteğe bağlı; denemedeki kazanım başarısı."><input className="field w-32" inputMode="numeric" value={baseline} onChange={(e) => setBaseline(e.target.value.replace(/\D/g, "").slice(0, 3))} /></Field>
      <p className="hint">Bu kazanım için açık bir dosya varsa yenisi açılmaz, mevcut dosya açılır.</p>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary" onClick={() => void save()}>Dosyayı aç</button>
    </div>
  );
}

export function OutcomeDetail({ id, viewer }: { id: string; viewer: Profile }) {
  const { subject, person, teacherSubjects, settings } = useBase();
  const q = useLoad(async () => {
    const [d, ex] = await Promise.all([loadOutcomeFile(id), loadExams()]);
    const blocker = d.file.status === "resolved" ? null : await ofResolveBlocker(id).catch(() => null);
    return { ...d, blocker, exam: ex.exams.find((e) => e.id === d.file.source_exam_id) };
  }, [id]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { file: f, events, checks, questions, lessons, blocker, exam } = q.data;
  const s = subject(f.subject_code);
  const teacher = viewer.role === "teacher" && teacherSubjects.some((t) => t.teacher_id === viewer.id && t.subject_code === f.subject_code);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); await q.reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-3xl">
      <Link href="/panel/kazanimlar/" className="btn btn-ghost btn-sm -ml-2 mb-3">Kazanım dosyalarına dön</Link>
      <PageTitle title={f.outcome_text}
        sub={`${s.label}. ${exam ? `${exam.title} denemesinde tespit edildi` : "Elle açıldı"}${f.baseline_pct !== null ? `, başlangıç başarısı %${Math.round(Number(f.baseline_pct))}` : ""}. Açan: ${person(f.opened_by)}.`}
        action={<OutcomeBadge status={f.status} />} />
      <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>

      {f.status === "resolved" ? (
        <div className="mb-8">
          <Notice tone="ok">{formatDate((f.resolved_at ?? "").slice(0, 10))} tarihinde {person(f.resolved_by)} giderildi olarak işaretledi. Sonraki bir denemede bu kazanım yine eşiğin altında kalırsa dosya kendiliğinden yeniden açılır.</Notice>
          {teacher && <button type="button" className="btn btn-ghost btn-sm mt-2 -ml-2" disabled={busy} onClick={() => void run(() => ofReopen(f.id, "Elle yeniden açıldı"))}>Yeniden aç</button>}
        </div>
      ) : (
        <div className="mb-8 rounded-3xl bg-sky px-5 py-4 ring-1 ring-line">
          <h2 className="font-display text-lg font-semibold">Giderildi kararı</h2>
          {blocker ? <p className="mt-1 text-sm text-mist">Henüz değil: {blocker}</p> : <p className="mt-1 text-sm text-mint">Koşullar sağlandı. Değerlendirmenize göre işaretleyebilirsiniz.</p>}
          {teacher && <ResolveBox disabled={!!blocker || busy} onResolve={(note) => void run(() => ofResolve(f.id, note))} />}
        </div>
      )}

      <Section title="Kontrol testleri" aside={<span className="text-sm text-mist">Eşik: {settings.mastery_min_questions}+ soru, %{settings.mastery_threshold}</span>}>
        {checks.length === 0 ? <p className="text-mist">Henüz kontrol testi yok.</p> : (
          <ul className="panel divide-y divide-line">
            {checks.map((c) => (
              <li key={c.id} className="flex items-center gap-4 px-4 py-2.5">
                <span className="w-24 shrink-0 text-sm text-mist">{formatDate(c.check_date)}</span>
                <span className="flex-1">
                  <span className="mb-1 block h-2 overflow-hidden rounded-full bg-sky"><span className={`block h-full rounded-full ${pct(c) >= settings.mastery_threshold ? "bg-mint" : "bg-sun"}`} style={{ width: `${pct(c)}%` }} /></span>
                  <span className="text-sm text-mist">{c.correct}/{c.question_count} doğru{c.new_questions ? "" : ", aynı sorular"}{c.note ? `. ${c.note}` : ""}</span>
                </span>
                <span className="num w-12 text-right font-semibold">%{pct(c)}</span>
              </li>
            ))}
          </ul>
        )}
        {teacher && f.status !== "resolved" && <CheckForm onSave={(d, n, c, nw, note) => run(() => ofAddCheck(f.id, d, n, c, nw, note))} />}
      </Section>

      <Section title={`Bağlı yanlış sorular (${questions.length})`}>
        {questions.length === 0 ? <p className="text-mist">Bağlı soru yok. Yanlış soru sayfasından bu dosyaya bağlayabilirsiniz.</p> : (
          <ul className="panel divide-y divide-line">
            {questions.map((w) => (
              <li key={w.id}><Link href={`/panel/soru/?id=${w.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-sky">
                <span className="font-bold">{w.question_no ? `${s.label} ${w.question_no}. soru` : w.source_note ?? `${s.label} sorusu`}</span>
                <span className="text-sm text-mist">{WQ_STATUS_ADULT[w.status]}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Çalışmalar">
        {teacher && f.status !== "resolved" && <WorkForm onSave={(k, n) => run(() => ofAddNote(f.id, k, n))} />}
        {lessons.length > 0 && (
          <ul className="mt-3 space-y-2">
            {lessons.map((l) => (
              <li key={l.id} className="panel px-4 py-3 text-sm"><b>Özel ders, {formatDate(l.lesson_date)}</b> <span className="text-mist">({person(l.teacher_id)}, {l.duration_minutes} dk)</span><p className="mt-0.5">{l.topics}</p></li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Geçmiş">
        <ol className="space-y-1.5 text-sm">
          {events.map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="w-24 shrink-0 text-mist">{formatDate(e.created_at.slice(0, 10))}</span>
              <span>
                {e.action === "work" && e.kind ? OUTCOME_WORK_KIND[e.kind] : OUTCOME_EVENT[e.action] ?? e.action}
                {e.actor ? <span className="text-mist">, {person(e.actor)}</span> : null}
                {e.note ? <span className="block text-mist">{e.note}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

function ResolveBox({ disabled, onResolve }: { disabled: boolean; onResolve: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <input className="field max-w-md flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Değerlendirme notu (isteğe bağlı)" maxLength={500} />
      <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => onResolve(note)}>Giderildi olarak işaretle</button>
    </div>
  );
}

function CheckForm({ onSave }: { onSave: (date: string, n: number, c: number, newQuestions: boolean, note: string) => Promise<void> }) {
  const [date, setDate] = useState(todayIstanbul());
  const [n, setN] = useState("");
  const [c, setC] = useState("");
  const [nw, setNw] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const nn = Number(n), cc = Number(c);
    if (!nn || nn < 1) return setError("Soru sayısını girin.");
    if (cc > nn) return setError("Doğru sayısı soru sayısını aşamaz.");
    setError(null);
    await onSave(date, nn, cc, nw, note);
    setN(""); setC(""); setNote("");
  }
  return (
    <div className="panel mt-3 space-y-3 px-5 py-4">
      <div className="grid grid-cols-3 gap-3">
        <Field label="Tarih"><input className="field" type="date" max={todayIstanbul()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Soru"><input className="field" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Doğru"><input className="field" inputMode="numeric" value={c} onChange={(e) => setC(e.target.value.replace(/\D/g, ""))} /></Field>
      </div>
      <Toggle checked={nw} onChange={setNw} label="Farklı sorularla yapıldı" hint="Aynı soruların tekrar doğru çözülmesi kazanımın öğrenildiğini göstermez." />
      <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Not (isteğe bağlı), ör. yeni nesil 10 soru" maxLength={500} />
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => void save()}>Testi kaydet</button>
    </div>
  );
}

function WorkForm({ onSave }: { onSave: (kind: string, note: string) => Promise<void> }) {
  const [kind, setKind] = useState<keyof typeof OUTCOME_WORK_KIND>("homework");
  const [note, setNote] = useState("");
  return (
    <div className="panel space-y-3 px-5 py-4">
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(OUTCOME_WORK_KIND) as (keyof typeof OUTCOME_WORK_KIND)[]).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-sm font-bold ${kind === k ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>{OUTCOME_WORK_KIND[k]}</button>
        ))}
      </div>
      <textarea className="field min-h-16" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ne yapıldı? Ör. temel düzey 20 soru ödevi verildi" />
      <button type="button" className="btn btn-quiet btn-sm" disabled={!note.trim()} onClick={() => void onSave(kind, note).then(() => setNote(""))}>Kaydet</button>
    </div>
  );
}
