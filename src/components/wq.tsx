"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ChevronRight, ExternalLink, ImagePlus, Plus, Trash2 } from "lucide-react";
import {
  addWqPhoto, loadExams, loadOutcomeFiles, loadWrongQuestion, ofCreate, ofLinkQuestion, loadWrongQuestions, photoUrls, removeWqPhoto, wqApprove, wqAskHelp,
  wqCreateManual, wqDismiss, wqReopen, wqReturn, wqReviewResult, wqSetStudentReason, wqSubmitResolve, wqTeacherUpdate,
} from "@/lib/data";
import { compressImage } from "@/lib/image";
import { errorText } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import {
  WQ_EVENT, WQ_REASONS, WQ_STATUS_ADULT, WQ_STATUS_STUDENT,
  type Exam, type Profile, type WqPhoto, type WqReason, type WqStatus, type WrongQuestion,
} from "@/lib/types";
import { formatDate, todayIstanbul } from "@/modules/planning/dates";
import { useBase } from "./base";
import { Empty, ErrorNote, Field, Loading, Notice, PageTitle, Section, Sheet, SubjectDot } from "./ui";

// ── Ortak yardımcılar ──

export function wqTitle(q: WrongQuestion, exam: Exam | undefined, subjectLabel: string) {
  if (q.question_no && (exam || q.exam_id)) return `${subjectLabel} ${q.question_no}. soru`;
  return q.source_note || `${subjectLabel} sorusu`;
}

export function wqSourceLine(q: WrongQuestion, exam: Exam | undefined) {
  if (q.exam_id && exam) return `${exam.title}, ${formatDate(exam.exam_date)}${q.kind === "blank" ? ", boş bırakıldı" : q.kind === "wrong" ? ", yanlış" : ""}`;
  if (q.source === "exam") return "Silinmiş bir deneme";
  return "Kendi eklediğin soru";
}

const STATUS_TONE: Record<WqStatus, string> = {
  new: "bg-sky text-mist",
  ready: "bg-iris-soft text-iris",
  asked: "bg-sun-soft text-amber",
  explained: "bg-iris-soft text-iris",
  resolved: "bg-sun-soft text-amber",
  mastered: "bg-mint-soft text-mint",
  retained: "bg-mint-soft text-mint",
  dismissed: "bg-sky text-mist",
};

export function WqBadge({ status, student }: { status: WqStatus; student: boolean }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_TONE[status]}`}>{(student ? WQ_STATUS_STUDENT : WQ_STATUS_ADULT)[status]}</span>;
}

function PhotoPicker({ label, onPick, busy, primary = false }: { label: string; onPick: (f: File) => void; busy: boolean; primary?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-2">
      <label className={`btn ${primary ? "btn-primary" : "btn-quiet"} btn-sm cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Camera size={16} />{busy ? "Yükleniyor…" : label}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
      </label>
      <label className={`btn btn-ghost btn-sm cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <ImagePlus size={16} />Galeriden
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
      </label>
    </span>
  );
}

function Photos({ photos, urls, canRemove, onRemove }: {
  photos: WqPhoto[]; urls: Record<string, string>; canRemove: (p: WqPhoto) => boolean; onRemove: (p: WqPhoto) => void;
}) {
  if (photos.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {photos.map((p) => (
        <li key={p.id} className="relative overflow-hidden rounded-2xl bg-sky ring-1 ring-line">
          {urls[p.path] ? (
            <a href={urls[p.path]} target="_blank" rel="noreferrer" aria-label="Fotoğrafı büyüt">
              {/* eslint-disable-next-line @next/next/no-img-element -- imzalı, kısa ömürlü bağlantı; statik dışa aktarımda next/image kullanılmaz */}
              <img src={urls[p.path]} alt="Soru fotoğrafı" className="aspect-[4/3] w-full object-cover" loading="lazy" />
            </a>
          ) : <div className="aspect-[4/3] w-full animate-pulse" />}
          {canRemove(p) && (
            <button type="button" onClick={() => onRemove(p)} aria-label="Fotoğrafı kaldır"
              className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-paper/90 text-mist shadow hover:text-error">
              <Trash2 size={15} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// ── Liste ──

type Group = { title: string; statuses: WqStatus[]; hint?: string; collapsed?: boolean };

const STUDENT_GROUPS: Group[] = [
  { title: "Yeniden çözme sırası sende", statuses: ["explained"], hint: "Hocan açıkladı. Soruyu kağıda tekrar çöz, sonra işaretle." },
  { title: "Fotoğrafını ekle", statuses: ["new"], hint: "Hepsini birden eklemen gerekmiyor. En çok takıldığın birkaç soruyla başla; hocan fotoğrafla görebilir." },
  { title: "Hazır", statuses: ["ready"], hint: "İstersen hocana sor, kendin çözdüysen hocana kontrol ettir." },
  { title: "Hocanda", statuses: ["asked", "resolved"] },
  { title: "Öğrendiklerin", statuses: ["mastered", "retained"] },
  { title: "Takip dışı", statuses: ["dismissed"], collapsed: true },
];

const TEACHER_GROUPS: Group[] = [
  { title: "İnceleme bekliyor", statuses: ["asked"] },
  { title: "Kontrol bekliyor", statuses: ["resolved"] },
  { title: "Öğrenci yeniden çözecek", statuses: ["explained"] },
  { title: "Fotoğrafı var, henüz sorulmadı", statuses: ["ready"] },
  { title: "Fotoğraf bekleniyor", statuses: ["new"], collapsed: true },
  { title: "Onaylananlar", statuses: ["mastered", "retained"], collapsed: true },
  { title: "Takip dışı", statuses: ["dismissed"], collapsed: true },
];

export function WqOverview({ base, viewer, examFilter }: { base: string; viewer: Profile; examFilter: string | null }) {
  const { subject, subjects, teacherSubjects } = useBase();
  const student = viewer.role === "student";
  const q = useLoad(async () => {
    const [wq, ex] = await Promise.all([loadWrongQuestions(), loadExams()]);
    return { ...wq, exams: ex.exams };
  }, []);
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const examMap = useMemo(() => new Map((q.data?.exams ?? []).map((e) => [e.id, e])), [q.data]);

  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;

  const visibleSubjects = viewer.role === "teacher"
    ? subjects.filter((s) => teacherSubjects.some((t) => t.teacher_id === viewer.id && t.subject_code === s.code))
    : subjects;
  const list = q.data.questions.filter((x) => (!subjectFilter || x.subject_code === subjectFilter) && (!examFilter || x.exam_id === examFilter));
  const photoCount = (id: string) => q.data!.photoKinds.filter((p) => p.wrong_question_id === id && p.kind === "question").length;
  const groups = student ? STUDENT_GROUPS : TEACHER_GROUPS;
  const filterExam = examFilter ? examMap.get(examFilter) : undefined;

  const total = list.length;
  const learned = list.filter((x) => x.status === "mastered" || x.status === "retained").length;
  const withPhoto = list.filter((x) => photoCount(x.id) > 0).length;
  const waiting = list.filter((x) => x.status === "asked" || x.status === "resolved").length;

  return (
    <div>
      <PageTitle
        title={student ? "Sorularım" : "Yanlış sorular"}
        sub={filterExam ? `${filterExam.title} denemesinin yanlış ve boş soruları.` : student
          ? "Yanlışlar, öğrenmenin en kısa yolu. Denemedeki yanlış ve boşların burada; kitaptan da soru ekleyebilirsin."
          : viewer.role === "teacher" ? "Branşınızdaki yanlış ve boş sorular. Öğrencinin sorduklarını açıklayın, yeniden çözümlerini onaylayın."
          : "Yanlış ve boş soruların takibi. Değerlendirmeyi branş öğretmenleri yapar."}
        action={student ? <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={18} />Soru ekle</button> : undefined} />

      {filterExam && <Link href={`${base}sorular/`} className="btn btn-ghost btn-sm -ml-2 mb-3">Bütün soruları göster</Link>}

      {total > 0 && (
        <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="panel px-3 py-3"><dt className="text-sm text-mist">Toplam</dt><dd className="num text-2xl font-semibold">{total}</dd></div>
          <div className="panel px-3 py-3"><dt className="text-sm text-mist">Fotoğraflı</dt><dd className="num text-2xl font-semibold">{withPhoto}</dd></div>
          <div className="panel px-3 py-3"><dt className="text-sm text-mist">{student ? "Hocanda" : "Öğretmende"}</dt><dd className="num text-2xl font-semibold">{waiting}</dd></div>
          <div className="panel px-3 py-3"><dt className="text-sm text-mist">Öğrenilen</dt><dd className="num text-2xl font-semibold text-mint">{learned}</dd></div>
        </dl>
      )}

      {visibleSubjects.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setSubjectFilter(null)} className={`rounded-full px-3 py-1 text-sm font-bold ${!subjectFilter ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>Hepsi</button>
          {visibleSubjects.map((s) => (
            <button key={s.code} type="button" onClick={() => setSubjectFilter(s.code)}
              className={`rounded-full px-3 py-1 text-sm font-bold ${subjectFilter === s.code ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>{s.label}</button>
          ))}
        </div>
      )}

      {viewer.role === "teacher" && total > 0 && !list.some((x) => x.status === "asked" || x.status === "resolved") && (
        <div className="mb-6"><Notice tone="ok">Şu an sizi bekleyen soru yok. Öğrenci bir soruyu sorduğunda veya yeniden çözdüğünde burada görünür.</Notice></div>
      )}

      {total === 0 ? (
        <Empty action={student ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setAdding(true)}><Plus size={16} />Kitaptan soru ekle</button> : undefined}>
          {student ? "Henüz soru yok. Okunan denemelerdeki yanlış ve boşların burada kendiliğinden listelenir." : "Bu seçimde soru yok."}
        </Empty>
      ) : groups.map((g) => {
        const items = list.filter((x) => g.statuses.includes(x.status));
        if (items.length === 0) return null;
        const isOpen = open[g.title] ?? !g.collapsed;
        return (
          <Section key={g.title} title={`${g.title} (${items.length})`}
            aside={g.collapsed ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen({ ...open, [g.title]: !isOpen })}>{isOpen ? "Gizle" : "Göster"}</button> : undefined}>
            {g.hint && isOpen && <p className="-mt-2 mb-2 text-sm text-mist">{g.hint}</p>}
            {isOpen && (
              <>
              <ul className="panel divide-y divide-line">
                {(showAll[g.title] || items.length <= 8 ? items : items.slice(0, 6)).map((x) => {
                  const ex = x.exam_id ? examMap.get(x.exam_id) : undefined;
                  const s = subject(x.subject_code);
                  return (
                    <li key={x.id}>
                      <Link href={`${base}soru/?id=${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sky">
                        <SubjectDot color={s.color} className="size-3" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">{wqTitle(x, ex, s.label)}</span>
                          <span className="block truncate text-sm text-mist">{wqSourceLine(x, ex)}{photoCount(x.id) ? `, ${photoCount(x.id)} fotoğraf` : ""}</span>
                        </span>
                        {!student && <WqBadge status={x.status} student={false} />}
                        <ChevronRight size={18} className="shrink-0 text-mist" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {items.length > 8 && !showAll[g.title] && (
                <button type="button" className="btn btn-ghost btn-sm mt-2 -ml-2" onClick={() => setShowAll({ ...showAll, [g.title]: true })}>Kalan {items.length - 6} soruyu göster</button>
              )}
              </>
            )}
          </Section>
        );
      })}

      {student && (
        <Sheet open={adding} onClose={() => setAdding(false)} title="Soru ekle">
          <AddQuestion exams={q.data.exams} base={base} />
        </Sheet>
      )}
    </div>
  );
}

function AddQuestion({ exams, base }: { exams: Exam[]; base: string }) {
  const { subjects } = useBase();
  const [subject, setSubject] = useState(subjects[1]?.code ?? subjects[0]!.code);
  const [from, setFrom] = useState<"book" | "exam">("book");
  const [note, setNote] = useState("");
  const [examId, setExamId] = useState(exams[0]?.id ?? "");
  const [no, setNo] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function save() {
    setError(null);
    if (!file) return setError("Sorunun fotoğrafını ekle.");
    if (from === "book" && !note.trim()) return setError("Sorunun nereden olduğunu kısaca yaz (ör. kitap ve sayfa).");
    if (from === "exam" && (!examId || !no)) return setError("Denemeyi ve soru numarasını seç.");
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const id = await wqCreateManual(subject, from === "book" ? note : "", from === "exam" ? examId : null, from === "exam" ? Number(no) : null);
      await addWqPhoto(id, "question", blob);
      router.push(`${base}soru/?id=${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <Field label="Ders"><select className="field" value={subject} onChange={(e) => setSubject(e.target.value)}>
        {subjects.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</select></Field>
      <div className="flex gap-2">
        <button type="button" onClick={() => setFrom("book")} className={`btn btn-sm ${from === "book" ? "btn-primary" : "btn-quiet"}`}>Kitap veya ödev</button>
        <button type="button" onClick={() => setFrom("exam")} disabled={exams.length === 0} className={`btn btn-sm ${from === "exam" ? "btn-primary" : "btn-quiet"}`}>Deneme</button>
      </div>
      {from === "book" ? (
        <Field label="Nereden?" hint="Ör. Kırmızı kitap s. 42, 5. soru"><input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
      ) : (
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="Deneme"><select className="field" value={examId} onChange={(e) => setExamId(e.target.value)}>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></Field>
          <Field label="Soru no"><input className="field" inputMode="numeric" value={no} onChange={(e) => setNo(e.target.value.replace(/\D/g, ""))} /></Field>
        </div>
      )}
      <div>
        <span className="label">Sorunun fotoğrafı</span>
        {file ? <p className="mb-2 text-sm text-mint">Fotoğraf seçildi: {file.name}</p> : null}
        <PhotoPicker label="Fotoğraf çek" onPick={setFile} busy={false} />
      </div>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Kaydediliyor…" : "Soruyu ekle"}</button>
    </div>
  );
}

// ── Ayrıntı ──

export function WqDetail({ id, base, viewer }: { id: string; base: string; viewer: Profile }) {
  const { subject, person, teacherSubjects } = useBase();
  const q = useLoad(async () => {
    // Kazanım dosyaları yüklenemezse soru sayfası yine açılır
    const [d, ex, of] = await Promise.all([loadWrongQuestion(id), loadExams(), loadOutcomeFiles().catch(() => ({ files: [], checks: [], links: [] }))]);
    const urls = await photoUrls(d.photos.map((p) => p.path));
    return { ...d, urls, exam: ex.exams.find((e) => e.id === d.question.exam_id), files: of.files };
  }, [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { question: w, photos, events, reviews, urls, exam, files } = q.data;
  const linkedFile = files.find((f) => f.id === w.outcome_file_id);
  const s = subject(w.subject_code);
  const student = viewer.role === "student";
  const teacher = viewer.role === "teacher" && teacherSubjects.some((t) => t.teacher_id === viewer.id && t.subject_code === w.subject_code);
  const today = todayIstanbul();
  const dueReview = reviews.find((r) => r.status === "pending" && r.due_date <= today);
  const pendingReviews = reviews.filter((r) => r.status === "pending");

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try { await fn(); await q.reload(); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  const upload = (kind: WqPhoto["kind"]) => (f: File) => void run("photo-" + kind, async () => addWqPhoto(w.id, kind, await compressImage(f)));
  const byKind = (k: WqPhoto["kind"][]) => photos.filter((p) => k.includes(p.kind));
  const canRemove = (p: WqPhoto) => p.uploaded_by === viewer.id || viewer.is_admin;
  const remove = (p: WqPhoto) => { if (confirm("Fotoğraf kaldırılsın mı?")) void run("remove", () => removeWqPhoto(p.id)); };

  return (
    <div className="max-w-3xl">
      <Link href={`${base}sorular/`} className="btn btn-ghost btn-sm -ml-2 mb-3">{student ? "Sorularıma dön" : "Sorulara dön"}</Link>
      <PageTitle title={wqTitle(w, exam, s.label)}
        sub={wqSourceLine(w, exam)}
        action={<WqBadge status={w.status} student={student} />} />
      <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>

      {student && dueReview && (
        <div className="mb-8 rounded-3xl bg-sun-soft px-5 py-5">
          <h2 className="text-lg font-semibold">Tekrar günü ({dueReview.step}/3)</h2>
          <p className="mt-1 text-ink/80">Fotoğrafa bakmadan soruyu kağıda yeniden çöz. Sonra nasıl geçtiğini işaretle.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void run("rev", () => wqReviewResult(dueReview.id, true))}>Rahat çözdüm</button>
            <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => void run("rev", () => wqReviewResult(dueReview.id, false))}>Yine zorlandım</button>
          </div>
          <p className="hint mt-2">“Yine zorlandım” dersen soru hocana geri döner; bu çok normal.</p>
        </div>
      )}

      <Section title="Soru" aside={student && w.status !== "dismissed" ? <PhotoPicker label="Fotoğraf çek" onPick={upload("question")} busy={busy === "photo-question"} primary={w.status === "new"} /> : undefined}>
        {byKind(["question"]).length === 0
          ? <Empty>{student ? "Sorunun fotoğrafını çek; hocan soruyu böyle görür. Fotoğrafta adın veya başka kişisel bilgi görünmesin." : "Öğrenci henüz soru fotoğrafı eklemedi."}</Empty>
          : <Photos photos={byKind(["question"])} urls={urls} canRemove={canRemove} onRemove={remove} />}
      </Section>

      {(byKind(["student_solution", "resolve"]).length > 0 || (student && ["ready", "explained", "asked"].includes(w.status))) && (
        <Section title={student ? "Benim çözümüm" : "Öğrencinin çözümü"}
          aside={student && ["ready", "explained", "asked"].includes(w.status) ? <PhotoPicker label="Çözümümü ekle" onPick={upload(w.status === "explained" ? "resolve" : "student_solution")} busy={busy?.startsWith("photo-") && busy !== "photo-question" ? true : false} /> : undefined}>
          {byKind(["student_solution", "resolve"]).length === 0
            ? <p className="text-sm text-mist">İstersen kendi çözüm denemenin fotoğrafını ekle; hocan nerede takıldığını görür.</p>
            : <Photos photos={byKind(["student_solution", "resolve"])} urls={urls} canRemove={canRemove} onRemove={remove} />}
        </Section>
      )}

      {student && ["new", "ready", "explained", "asked"].includes(w.status) && (
        <StudentReason w={w} onSaved={() => void q.reload()} />
      )}

      {(w.teacher_explanation || byKind(["teacher_solution"]).length > 0 || w.resource_url) && (
        <Section title={student ? "Hocanın açıklaması" : "Öğretmen açıklaması"}>
          <div className="panel space-y-3 px-5 py-4">
            {w.teacher_explanation && <p className="whitespace-pre-line">{w.teacher_explanation}</p>}
            {w.resource_url && <a href={w.resource_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 font-bold text-iris"><ExternalLink size={16} />Kaynağı aç</a>}
            {(w.teacher_reason || w.outcome_text) && (
              <p className="text-sm text-mist">{w.teacher_reason ? `Hata nedeni: ${WQ_REASONS[w.teacher_reason]}` : ""}{w.teacher_reason && w.outcome_text ? ". " : ""}{w.outcome_text ? `Kazanım: ${w.outcome_text}` : ""}</p>
            )}
            <Photos photos={byKind(["teacher_solution"])} urls={urls} canRemove={canRemove} onRemove={remove} />
          </div>
        </Section>
      )}

      {student && <StudentActions w={w} busy={busy} run={run} />}
      {teacher && <TeacherPanel w={w} busy={busy} run={run} upload={upload("teacher_solution")} uploading={busy === "photo-teacher_solution"} />}
      {teacher && w.status !== "dismissed" && (
        <Section title="Kazanım dosyası">
          <div className="panel space-y-2 px-5 py-4">
            <p className="text-sm text-mist">Soruyu bir kazanım dosyasına bağlarsanız, dosya giderildi sayılmadan önce bu sorunun onaylanması gerekir.</p>
            <div className="flex flex-wrap gap-2">
              <select className="field max-w-md flex-1" aria-label="Kazanım dosyası" value={w.outcome_file_id ?? ""} disabled={!!busy}
                onChange={(e) => void run("link", () => ofLinkQuestion(w.id, e.target.value || null))}>
                <option value="">Bağlı değil</option>
                {files.filter((f) => f.subject_code === w.subject_code && (f.status !== "resolved" || f.id === w.outcome_file_id)).map((f) => <option key={f.id} value={f.id}>{f.outcome_text}</option>)}
              </select>
              {!w.outcome_file_id && w.outcome_text && (
                <button type="button" className="btn btn-quiet btn-sm" disabled={!!busy}
                  onClick={() => void run("of", async () => ofLinkQuestion(w.id, await ofCreate(w.subject_code, w.outcome_text!, w.exam_id, null)))}>
                  “{w.outcome_text.length > 40 ? w.outcome_text.slice(0, 40) + "…" : w.outcome_text}” için dosya aç
                </button>
              )}
            </div>
            {linkedFile && <Link href={`/panel/kazanim/?id=${linkedFile.id}`} className="text-sm font-bold text-iris">Dosyaya git</Link>}
          </div>
        </Section>
      )}
      {!student && !teacher && viewer.role === "teacher" && <Notice>Bu soru başka bir branşta; yalnızca dersin öğretmeni değerlendirebilir.</Notice>}

      {pendingReviews.length > 0 && (
        <Section title="Tekrar planı">
          <ul className="flex flex-wrap gap-2 text-sm">
            {reviews.filter((r) => r.status !== "cancelled").map((r) => (
              <li key={r.id} className={`rounded-full px-3 py-1 ${r.status === "ok" ? "bg-mint-soft text-mint" : r.status === "again" ? "bg-amber-soft text-amber" : "bg-sky text-mist ring-1 ring-line"}`}>
                {r.step}. tekrar: {formatDate(r.due_date)}{r.status === "ok" ? ", tamam" : r.status === "again" ? ", zorlandı" : ""}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {w.status === "dismissed" && w.dismiss_reason && <Notice>Takip dışı bırakıldı: {w.dismiss_reason}</Notice>}

      <Section title="Geçmiş" className="mt-8">
        <ol className="space-y-1.5 text-sm">
          {events.map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="w-24 shrink-0 text-mist">{formatDate(e.created_at.slice(0, 10))}</span>
              <span>{WQ_EVENT[e.action] ?? e.action}{e.actor ? <span className="text-mist">, {person(e.actor)}</span> : null}{e.note ? <span className="block text-mist">“{e.note}”</span> : null}</span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

// Seçim değişince ve not alanından çıkınca kendiliğinden kaydedilir (ayrı bir kaydet adımı unutulmasın)
function StudentReason({ w, onSaved }: { w: WrongQuestion; onSaved: () => void }) {
  const [reason, setReason] = useState<WqReason | "">(w.student_reason ?? "");
  const [note, setNote] = useState(w.student_note ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(r: WqReason | "", n: string) {
    setError(null);
    try { await wqSetStudentReason(w.id, r || null, n); setSaved(true); onSaved(); } catch (e) { setError(errorText(e)); }
  }
  return (
    <Section title="Neden yanlış oldu sence?" aside={saved ? <span className="text-sm text-mint">Kaydedildi</span> : undefined}>
      <div className="panel space-y-3 px-5 py-4">
        <select className="field" value={reason} aria-label="Hata nedeni"
          onChange={(e) => { const r = e.target.value as WqReason | ""; setReason(r); void save(r, note); }}>
          <option value="">Seç (isteğe bağlı)</option>
          {(Object.keys(WQ_REASONS) as WqReason[]).map((r) => <option key={r} value={r}>{WQ_REASONS[r]}</option>)}
        </select>
        <textarea className="field min-h-16" maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); setSaved(false); }}
          onBlur={() => { if (note !== (w.student_note ?? "")) void save(reason, note); }} placeholder="Nerede takıldığını kısaca yazabilirsin" />
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Section>
  );
}

function StudentActions({ w, busy, run }: { w: WrongQuestion; busy: string | null; run: (k: string, fn: () => Promise<unknown>) => Promise<void> }) {
  const [note, setNote] = useState("");
  if (w.status === "ready") {
    return (
      <div className="mb-8 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void run("ask", () => wqAskHelp(w.id, ""))}>Hocama sor</button>
        <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => void run("res", () => wqSubmitResolve(w.id, "Kendim çözdüm"))}>Kendim çözdüm, hocam kontrol etsin</button>
      </div>
    );
  }
  if (w.status === "explained") {
    return (
      <div className="panel mb-8 space-y-3 px-5 py-4">
        <h2 className="text-lg font-semibold">Şimdi sıra sende</h2>
        <p className="text-sm text-mist">Açıklamayı oku, soruyu kağıda yeniden çöz. İstersen çözümünün fotoğrafını yukarıdan ekle.</p>
        <textarea className="field min-h-16" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hocana kısa bir not (isteğe bağlı)" />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void run("res", () => wqSubmitResolve(w.id, note))}>Yeniden çözdüm</button>
          <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => void run("ask", () => wqAskHelp(w.id, note || "Hâlâ anlamadım"))}>Hâlâ anlamadım</button>
        </div>
      </div>
    );
  }
  if (w.status === "asked") return <div className="mb-8"><Notice>Soru hocanda. Açıkladığında burada göreceksin.</Notice></div>;
  if (w.status === "resolved") return <div className="mb-8"><Notice>Yeniden çözümünü hocan kontrol ediyor.</Notice></div>;
  if (w.status === "mastered") return <div className="mb-8"><Notice tone="ok">Hocan onayladı. Kalıcı olsun diye bu soru belirli günlerde tekrar karşına çıkacak.</Notice></div>;
  if (w.status === "retained") return <div className="mb-8"><Notice tone="ok">Bu soru artık kalıcı. Eline sağlık!</Notice></div>;
  return null;
}

function TeacherPanel({ w, busy, run, upload, uploading }: {
  w: WrongQuestion; busy: string | null; run: (k: string, fn: () => Promise<unknown>) => Promise<void>; upload: (f: File) => void; uploading: boolean;
}) {
  const [explanation, setExplanation] = useState(w.teacher_explanation ?? "");
  const [url, setUrl] = useState(w.resource_url ?? "");
  const [reason, setReason] = useState<WqReason | "">(w.teacher_reason ?? w.student_reason ?? "");
  const [outcome, setOutcome] = useState(w.outcome_text ?? "");
  const [returnNote, setReturnNote] = useState("");
  const [dismissing, setDismissing] = useState(false);
  const [dismissReason, setDismissReason] = useState("");
  const save = (requestResolve: boolean) => run("teach", () => wqTeacherUpdate(w.id, explanation, url, reason || null, outcome, requestResolve));

  if (w.status === "dismissed") {
    return <div className="mb-8"><button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => void run("reopen", () => wqReopen(w.id))}>Yeniden takibe al</button></div>;
  }

  return (
    <div className="mb-8 space-y-6">
      {w.status === "resolved" && (
        <div className="rounded-3xl bg-sun-soft px-5 py-5">
          <h2 className="text-lg font-semibold">Yeniden çözümü kontrol edin</h2>
          <p className="mt-1 text-sm text-ink/80">Onaylarsanız soru 3, 7 ve 15 gün sonra öğrencinin tekrar listesine düşer.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void run("approve", () => wqApprove(w.id))}>Onayla</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <input className="field max-w-md flex-1" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} placeholder="Bir daha denemesi için kısa not" maxLength={300} />
            <button type="button" className="btn btn-quiet" disabled={!!busy || !returnNote.trim()} onClick={() => void run("return", () => wqReturn(w.id, returnNote))}>Bir daha denesin</button>
          </div>
        </div>
      )}

      <Section title="Değerlendirme">
        <div className="panel space-y-4 px-5 py-4">
          <Field label="Açıklama" hint="Öğrenci görür. Kısa ve adım adım yazmak en iyisi.">
            <textarea className="field min-h-28" maxLength={2000} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
          </Field>
          <div>
            <span className="label">Çözüm fotoğrafı</span>
            <PhotoPicker label="Çözümü çek" onPick={upload} busy={uploading} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hata nedeni"><select className="field" value={reason} onChange={(e) => setReason(e.target.value as WqReason | "")}>
              <option value="">Seçilmedi</option>
              {(Object.keys(WQ_REASONS) as WqReason[]).map((r) => <option key={r} value={r}>{WQ_REASONS[r]}</option>)}</select></Field>
            <Field label="Kazanım" hint="İsteğe bağlı."><input className="field" maxLength={300} value={outcome} onChange={(e) => setOutcome(e.target.value)} /></Field>
          </div>
          <Field label="Video veya kaynak bağlantısı" hint="İsteğe bağlı, https:// ile başlamalı."><input className="field" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void save(true)}>Kaydet ve yeniden çözmesini iste</button>
            <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => void save(false)}>Yalnızca kaydet</button>
            {["asked", "ready", "explained"].includes(w.status) && (
              <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => void run("approve", () => wqApprove(w.id))}>Doğrudan onayla</button>
            )}
          </div>
        </div>
      </Section>

      <div>
        {!dismissing ? (
          <button type="button" className="btn btn-ghost btn-sm -ml-2" onClick={() => setDismissing(true)}>Takip dışı bırak</button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input className="field max-w-md flex-1" value={dismissReason} onChange={(e) => setDismissReason(e.target.value)} placeholder="Gerekçe (ör. müfredat dışı)" maxLength={300} />
            <button type="button" className="btn btn-quiet" disabled={!dismissReason.trim() || !!busy} onClick={() => void run("dismiss", () => wqDismiss(w.id, dismissReason))}>Takip dışı bırak</button>
            <button type="button" className="btn btn-ghost" onClick={() => setDismissing(false)}>Vazgeç</button>
          </div>
        )}
      </div>
    </div>
  );
}
