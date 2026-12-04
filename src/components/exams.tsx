"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, Upload } from "lucide-react";
import { deleteExam, loadExam, loadExams, loadWrongQuestions, pdfUrl, removePdf, updateExam } from "@/lib/data";
import { FOLLOW_UP_LABEL, followUp } from "@/modules/exams/followup";
import { NewOutcome } from "./outcomes";
import { errorText } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import type { Exam, ExamResult, Profile } from "@/lib/types";
import { ALL_SUBJECTS, lastChange, subjectSeries, totalSeries } from "@/modules/exams/report";
import { approxPercentile } from "@/modules/motivation/target";
import { formatDate } from "@/modules/planning/dates";
import { useBase } from "./base";
import { NetChart } from "./net-chart";
import { Empty, ErrorNote, Field, Loading, PageTitle, Section, Sheet, SubjectDot } from "./ui";

const fmt = (v: number) => v.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const signed = (v: number) => (v > 0 ? `+${fmt(v)}` : fmt(v));

export function OpenPdf({ path, className = "btn btn-quiet btn-sm" }: { path: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    // Pencere önce açılır (açılır pencere engelleyicisine takılmamak için), sonra imzalı bağlantıya yönlenir
    const w = window.open("", "_blank");
    setBusy(true);
    try {
      const url = await pdfUrl(path);
      if (w) w.location.href = url; else window.location.href = url;
    } catch (e) {
      w?.close();
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className={className} onClick={() => void open()} disabled={busy}><ExternalLink size={16} />PDF&apos;i aç</button>
      {error && <span className="text-sm text-error">{error}</span>}
    </>
  );
}

export function ExamsOverview({ base, viewer, showRankings }: { base: string; viewer: Profile; showRankings: boolean }) {
  const { subject } = useBase();
  const q = useLoad(loadExams, []);
  const [focus, setFocus] = useState<string>("toplam");
  const asc = useMemo(() => [...(q.data?.exams ?? [])].sort((a, b) => (a.exam_date < b.exam_date ? -1 : 1)), [q.data]);
  const results = q.data?.results ?? [];
  const rr = results.map((r) => ({ examId: r.exam_id, code: r.subject_code, questions: r.questions, correct: r.correct, wrong: r.wrong, blank: r.blank, net: Number(r.net) }));
  const ex = asc.map((e) => ({ id: e.id, date: e.exam_date, title: e.title, publisher: e.publisher }));
  const series = focus === "toplam" ? totalSeries(ex, rr) : subjectSeries(ex, rr, focus);
  const max = focus === "toplam" ? 90 : subject(focus).lgs_questions;
  const change = lastChange(series);

  return (
    <div>
      <PageTitle title="Denemeler" sub={viewer.role === "student" ? "Her deneme bir fotoğraf; asıl önemli olan yolun yönü." : "Deneme sonuç belgeleri ve net gelişimi."}
        action={<Link href={`${base}deneme-yukle/`} className="btn btn-primary"><Upload size={18} />Deneme yükle</Link>} />
      {q.error && <ErrorNote>{q.error}</ErrorNote>}
      {q.loading && !q.data ? <Loading /> : asc.length === 0 ? (
        <Empty>Henüz deneme yüklenmedi. Deneme sonuç belgesinin PDF&apos;ini yüklediğinde netler ve gelişim burada görünür.</Empty>
      ) : (
        <>
          <Section title="Net gelişimi" aside={change !== null ? <span className="text-sm text-mist">Son değişim {signed(change)}</span> : <span className="text-sm text-mist">İlk ölçüm</span>}>
            <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Ders seçimi">
              {["toplam", ...ALL_SUBJECTS].map((c) => (
                <button key={c} type="button" role="tab" aria-selected={focus === c} onClick={() => setFocus(c)}
                  className={`rounded-full px-3 py-1 text-sm font-bold ${focus === c ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>
                  {c === "toplam" ? "Toplam" : subject(c).label}
                </button>
              ))}
            </div>
            {series.filter((p) => p.value !== null).length === 0
              ? <p className="text-sm text-mist">Bu seçim için net bilgisi olan deneme yok.</p>
              : <div className="panel p-3"><NetChart points={series} max={max} label={`${focus === "toplam" ? "Toplam" : subject(focus).label} net gelişimi`} color={focus === "toplam" ? undefined : subject(focus).color} /></div>}
          </Section>
          <Section title="Bütün denemeler">
            <ul className="panel divide-y divide-line">
              {[...asc].reverse().map((e) => <ExamLine key={e.id} exam={e} results={results.filter((r) => r.exam_id === e.id)} href={`${base}deneme/?id=${e.id}`} showRankings={showRankings} />)}
            </ul>
          </Section>
        </>
      )}
    </div>
  );
}

function ExamLine({ exam, results, href, showRankings }: { exam: Exam; results: ExamResult[]; href: string; showRankings: boolean }) {
  const total = results.length === 6 ? results.reduce((a, r) => a + Number(r.net), 0) : null;
  const pct = showRankings ? approxPercentile(exam.general_rank, exam.general_participants) : null;
  return (
    <li>
      <Link href={href} className="flex items-center gap-4 px-4 py-3 hover:bg-sky">
        <FileText size={20} className="shrink-0 text-mist" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{exam.title}</span>
          <span className="block text-sm text-mist">{formatDate(exam.exam_date, true)}{exam.publisher ? `, ${exam.publisher}` : ""}{exam.entry_mode === "pdf_only" ? ", yalnızca PDF" : ""}</span>
        </span>
        <span className="text-right">
          {total !== null && <span className="num block text-lg font-semibold">{fmt(Math.round(total * 100) / 100)} <span className="font-sans text-sm font-normal text-mist">net</span></span>}
          {showRankings && exam.score !== null && <span className="block text-sm text-mist">{fmt(Number(exam.score))} puan{pct !== null ? `, %${fmt(pct)}` : ""}</span>}
        </span>
      </Link>
    </li>
  );
}

export function ExamDetail({ id, base, viewer, showRankings }: { id: string; base: string; viewer: Profile; showRankings: boolean }) {
  const { subject, person, teacherSubjects, settings } = useBase();
  const router = useRouter();
  const q = useLoad(async () => {
    const [d, wq] = await Promise.all([loadExam(id), loadWrongQuestions()]);
    return { ...d, wqStatuses: wq.questions.filter((w) => w.exam_id === id).map((w) => w.status) };
  }, [id]);
  const [editing, setEditing] = useState(false);
  const [opening, setOpening] = useState<{ subject: string; text: string; baseline: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { exam, results, outcomes, wqStatuses } = q.data;
  const fu = followUp(wqStatuses);
  const canEdit = viewer.is_admin || exam.uploaded_by === viewer.id;
  const sorted = [...results].sort((a, b) => subject(a.subject_code).sort - subject(b.subject_code).sort);
  const total = results.length === 6 ? sorted.reduce((a, r) => a + Number(r.net), 0) : null;
  const pct = approxPercentile(exam.general_rank, exam.general_participants);

  async function remove() {
    if (!confirm("Bu deneme ve PDF'i kalıcı olarak silinsin mi?")) return;
    try {
      const path = await deleteExam(exam.id);
      if (path) await removePdf(path);
      router.replace(`${base}denemeler/`);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div>
      <Link href={`${base}denemeler/`} className="btn btn-ghost btn-sm -ml-2 mb-3">Denemelere dön</Link>
      <PageTitle title={exam.title}
        sub={`${formatDate(exam.exam_date, true)}${exam.publisher ? `, ${exam.publisher}` : ""}. Yükleyen: ${person(exam.uploaded_by)}`}
        action={<div className="flex flex-wrap gap-2"><OpenPdf path={exam.pdf_path} className="btn btn-primary" />
          {canEdit && <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>Düzenle</button>}</div>} />
      <ErrorNote>{error}</ErrorNote>
      {fu !== "none" && <p className="-mt-3 mb-6 text-sm text-mist">Takip durumu: <b className="text-ink">{FOLLOW_UP_LABEL[fu]}</b></p>}

      {(total !== null || (showRankings && exam.score !== null)) && (
        <dl className="mb-8 flex flex-wrap gap-x-10 gap-y-3">
          {total !== null && <div><dt className="text-sm text-mist">Toplam net</dt><dd className="num text-4xl font-semibold">{fmt(Math.round(total * 100) / 100)}</dd></div>}
          {showRankings && exam.score !== null && <div><dt className="text-sm text-mist">Deneme puanı</dt><dd className="num text-4xl font-semibold">{fmt(Number(exam.score))}</dd></div>}
          {showRankings && pct !== null && (
            <div><dt className="text-sm text-mist">Genel sıralama</dt><dd className="num text-4xl font-semibold">%{fmt(pct)}</dd>
              <dd className="hint max-w-[28ch]">Deneme katılımcıları LGS&apos;ye girenlerle aynı grup değildir; yaklaşık bir bilgidir.</dd></div>
          )}
        </dl>
      )}

      {sorted.length === 0 ? (
        <Empty>Bu deneme için yalnızca PDF kaydedildi. Sonuçları PDF&apos;ten görebilirsin.</Empty>
      ) : (
        <Section title="Ders sonuçları">
          <div className="panel overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead className="text-sm text-mist">
                <tr className="border-b border-line"><th className="px-4 py-2 font-bold">Ders</th><th className="px-2 py-2 font-bold">Doğru</th><th className="px-2 py-2 font-bold">Yanlış</th><th className="px-2 py-2 font-bold">Boş</th><th className="px-2 py-2 font-bold">Net</th><th className="px-4 py-2 font-bold">Yanlış / boş sorular</th></tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const s = subject(r.subject_code);
                  const mine = viewer.role === "teacher" && teacherSubjects.some((t) => t.teacher_id === viewer.id && t.subject_code === r.subject_code);
                  return (
                    <tr key={r.subject_code} className={`border-b border-line last:border-0 ${mine ? "bg-iris-soft" : ""}`}>
                      <td className="px-4 py-2.5 font-bold"><span className="inline-flex items-center gap-2"><SubjectDot color={s.color} />{s.label}</span></td>
                      <td className="num px-2">{r.correct}</td><td className="num px-2">{r.wrong}</td><td className="num px-2">{r.blank}</td>
                      <td className="num px-2 font-semibold">{fmt(Number(r.net))}</td>
                      <td className="px-4 text-sm text-mist">
                        {r.wrong_questions.length ? `Yanlış: ${r.wrong_questions.join(", ")}` : ""}
                        {r.wrong_questions.length && r.blank_questions.length ? ". " : ""}
                        {r.blank_questions.length ? `Boş: ${r.blank_questions.join(", ")}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {sorted.some((r) => r.wrong_questions.length || r.blank_questions.length) && (
        <div className="mb-8">
          <Link href={`${base}sorular/?deneme=${exam.id}`} className="btn btn-quiet">
            {viewer.role === "student" ? "Bu denemedeki yanlışlarım" : "Bu denemenin yanlış soruları"}
          </Link>
        </div>
      )}

      {outcomes.length > 0 && (
        <Section title="Kazanımlar" aside={<span className="text-sm text-mist">Belgedeki tabloya göre</span>}>
          <div className="space-y-6">
            {ALL_SUBJECTS.filter((c) => outcomes.some((o) => o.subject_code === c)).map((c) => (
              <div key={c}>
                <h3 className="mb-2 flex items-center gap-2 font-bold"><SubjectDot color={subject(c).color} />{subject(c).label}</h3>
                <ul className="panel divide-y divide-line">
                  {outcomes.filter((o) => o.subject_code === c).map((o) => {
                    const low = o.success_pct !== null && Number(o.success_pct) < settings.mastery_threshold && o.is_consistent;
                    const canOpen = low && viewer.role === "teacher" && teacherSubjects.some((t) => t.teacher_id === viewer.id && t.subject_code === c);
                    return (
                      <li key={o.id} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                        <span className="flex-1">{o.text}{!o.is_consistent && <span className="text-mist"> (belgedeki sayılar tutarsız)</span>}</span>
                        {canOpen && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpening({ subject: c, text: o.text, baseline: o.success_pct === null ? null : Number(o.success_pct) })}>Dosya aç</button>}
                        <span className={`num shrink-0 ${low ? "text-amber" : "text-mist"}`}>{o.correct}/{o.questions}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Sheet open={opening !== null} onClose={() => setOpening(null)} title="Kazanım dosyası aç">
        {opening && <NewOutcome subjects={[{ code: opening.subject, label: subject(opening.subject).label }]}
          initial={{ subject: opening.subject, text: opening.text, examId: exam.id, baseline: opening.baseline }} />}
      </Sheet>

      {canEdit && (
        <Sheet open={editing} onClose={() => setEditing(false)} title="Denemeyi düzenle">
          <EditExam exam={exam} onSaved={() => { setEditing(false); void q.reload(); }} onDelete={() => void remove()} />
        </Sheet>
      )}
    </div>
  );
}

function EditExam({ exam, onSaved, onDelete }: { exam: Exam; onSaved: () => void; onDelete: () => void }) {
  const [title, setTitle] = useState(exam.title);
  const [publisher, setPublisher] = useState(exam.publisher ?? "");
  const [date, setDate] = useState(exam.exam_date);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    try {
      await updateExam(exam.id, title, publisher, date);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <div className="space-y-4">
      <Field label="Deneme adı"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Yayınevi"><input className="field" value={publisher} onChange={(e) => setPublisher(e.target.value)} /></Field>
      <Field label="Tarih"><input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Kaydet</button>
        <button type="button" className="btn btn-ghost text-error" onClick={onDelete}>Denemeyi sil</button>
      </div>
    </div>
  );
}
