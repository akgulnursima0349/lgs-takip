"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Pencil } from "lucide-react";
import { useBase } from "@/components/base";
import { RequestLine } from "@/components/requests";
import { ErrorNote, Field, Loading, Notice, PageTitle, Section, Sheet, SubjectDot, minutesText } from "@/components/ui";
import { checkAssignment, createRequest, deleteAssignment, loadAssignment, loadRequests } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DIFFICULTY, PRIORITY, REASONS, REQUEST_KINDS, type CoordinationRequest } from "@/lib/types";
import { formatDate, dayShort, todayIstanbul } from "@/modules/planning/dates";


function Inner() {
  const id = useSearchParams().get("id") ?? "";
  const { profile } = useSession();
  const { subject, person } = useBase();
  const router = useRouter();
  const today = todayIstanbul();
  const q = useLoad(async () => {
    const [a, reqs] = await Promise.all([loadAssignment(id), loadRequests()]);
    return { ...a, requests: reqs.filter((r) => r.assignment_id === id) };
  }, [id]);
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { assignment: a, tasks, requests } = q.data;
  const mine = a.teacher_id === profile!.id;
  const s = subject(a.subject_code);

  async function remove() {
    if (!confirm("Bu ödev ve günlük görevleri silinsin mi?")) return;
    try { await deleteAssignment(a.id); router.replace("/panel/odevler/"); } catch (e) { setError(errorText(e)); }
  }

  return (
    <div className="max-w-3xl">
      <Link href="/panel/odevler/" className="btn btn-ghost btn-sm -ml-2 mb-3">Ödevlere dön</Link>
      <PageTitle title={a.title}
        sub={<span className="inline-flex flex-wrap items-center gap-x-2"><SubjectDot color={s.color} />{s.label}, {person(a.teacher_id)}. Teslim {formatDate(a.due_date, true)}. {PRIORITY[a.priority]}.</span>}
        action={mine ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/panel/odev-duzenle/?id=${a.id}`} className="btn btn-quiet"><Pencil size={16} />Düzenle</Link>
            <button type="button" className="btn btn-primary" onClick={() => setChecking(true)}><Check size={16} />{a.teacher_checked_at ? "Kontrol notu" : "Kontrol ettim"}</button>
          </div>
        ) : profile!.role !== "student" ? <button type="button" className="btn btn-quiet" onClick={() => setAsking(true)}>Düzenleme talep et</button> : undefined} />
      <ErrorNote>{error}</ErrorNote>
      {(a.source || a.description) && (
        <div className="mb-8 space-y-1">
          {a.source && <p><span className="text-mist">Kaynak: </span>{a.source}</p>}
          {a.description && <p>{a.description}</p>}
        </div>
      )}
      {a.teacher_checked_at && <div className="mb-6"><Notice tone="ok">Öğretmen kontrol etti{a.teacher_note ? `: “${a.teacher_note}”` : "."}</Notice></div>}

      <Section title="Günlük görevler">
        <ul className="panel divide-y divide-line">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-4 px-4 py-3">
              <span className="w-24 shrink-0 font-bold">{dayShort(t.planned_date)} {formatDate(t.planned_date)}</span>
              <span className="flex-1 text-mist">{t.question_count ? `${t.question_count} soru, ` : ""}{minutesText(t.estimated_minutes)}</span>
              <span className="text-right text-sm">
                {t.status === "done" ? <span className="text-mint">Tamamlandı{t.difficulty ? `, ${DIFFICULTY[t.difficulty].toLocaleLowerCase("tr-TR")}` : ""}</span>
                  : t.status === "not_finished" ? <span className="text-amber">Bitiremedi: {t.not_finished_reason ? REASONS[t.not_finished_reason].toLocaleLowerCase("tr-TR") : ""}</span>
                  : t.planned_date < today ? <span className="text-mist">İşaretlenmedi</span> : <span className="text-mist">Planlandı</span>}
              </span>
            </li>
          ))}
        </ul>
        {mine && tasks.some((t) => t.status === "not_finished" || (t.status === "todo" && t.planned_date < today)) && (
          <p className="hint mt-2">Bitirilemeyen görevleri yeniden planlamak için ödevi düzenleyin; tamamlananlar korunur.</p>
        )}
      </Section>

      <Section title="Talepler">
        {requests.length === 0 ? <p className="text-mist">Bu ödev için talep yok.</p> : (
          <ul className="space-y-2">{requests.map((r) => <RequestLine key={r.id} r={r} />)}</ul>
        )}
        {mine && requests.some((r) => r.status === "pending") && <Link href="/panel/talepler/" className="btn btn-quiet btn-sm mt-3">Talepleri yanıtla</Link>}
      </Section>

      {mine && <button type="button" className="btn btn-ghost text-error -ml-2" onClick={() => void remove()}>Ödevi sil</button>}

      <Sheet open={asking} onClose={() => setAsking(false)} title="Düzenleme talebi">
        <RequestForm assignmentId={a.id} teacherName={person(a.teacher_id)} onDone={() => { setAsking(false); void q.reload(); }} />
      </Sheet>
      <Sheet open={checking} onClose={() => setChecking(false)} title="Ödev kontrolü">
        <CheckForm id={a.id} checked={!!a.teacher_checked_at} note={a.teacher_note ?? ""} onDone={() => { setChecking(false); void q.reload(); }} />
      </Sheet>
    </div>
  );
}

function RequestForm({ assignmentId, teacherName, onDone }: { assignmentId: string; teacherName: string; onDone: () => void }) {
  const [kind, setKind] = useState<CoordinationRequest["kind"]>("postpone");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function send() {
    if (!message.trim()) return setError("Kısa bir gerekçe yazın.");
    try { await createRequest(assignmentId, kind, message); onDone(); } catch (e) { setError(errorText(e)); }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-mist">Talep {teacherName} öğretmene iletilir. Ödevi yalnızca sahibi değiştirebilir.</p>
      <Field label="Ne öneriyorsunuz?">
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as CoordinationRequest["kind"])}>
          {(Object.keys(REQUEST_KINDS) as CoordinationRequest["kind"][]).map((k) => <option key={k} value={k}>{REQUEST_KINDS[k]}</option>)}
        </select>
      </Field>
      <Field label="Gerekçe"><textarea className="field min-h-24" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Ör. Perşembe fen yazılısı var; matematik ödevini cumaya kaydırabilir miyiz?" /></Field>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary" onClick={() => void send()}>Talebi gönder</button>
    </div>
  );
}

function CheckForm({ id, checked, note, onDone }: { id: string; checked: boolean; note: string; onDone: () => void }) {
  const [text, setText] = useState(note);
  const [error, setError] = useState<string | null>(null);
  async function save(c: boolean) {
    try { await checkAssignment(id, c, text); onDone(); } catch (e) { setError(errorText(e)); }
  }
  return (
    <div className="space-y-4">
      <Field label="Öğrenciye kısa not" hint="İsteğe bağlı; öğrenci ödevi açtığında görür."><textarea className="field min-h-20" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => void save(true)}>Kontrol edildi olarak kaydet</button>
        {checked && <button type="button" className="btn btn-ghost" onClick={() => void save(false)}>Kontrolü geri al</button>}
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
