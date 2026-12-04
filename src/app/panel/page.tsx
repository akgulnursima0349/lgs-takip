"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useBase } from "@/components/base";
import { OpenPdf } from "@/components/exams";
import { ErrorNote, Loading, Notice, PageTitle, Section, SubjectDot, minutesText } from "@/components/ui";
import { WeekLoad } from "@/components/week-load";
import { loadAssignmentsBetween, loadExams, loadPendingReplan, loadReflections, loadRequests, loadWrongQuestions, sendKudos } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DIFFICULTY, REASONS, REQUEST_KINDS } from "@/lib/types";
import { countdown } from "@/modules/motivation/countdown";
import { addDays, dateRange, formatDate, todayIstanbul, weekStart, dayShort } from "@/modules/planning/dates";
import { dayLoads } from "@/modules/planning/load";

export default function PanelHome() {
  const { profile } = useSession();
  const { settings, capacity, subject, person, profiles } = useBase();
  const today = todayIstanbul();
  const [start, setStart] = useState(weekStart(today));
  const end = addDays(start, 6);
  const student = profiles.find((p) => p.role === "student");
  const isTeacher = profile!.role === "teacher";

  const week = useLoad(() => loadAssignmentsBetween(start, end), [start]);
  const side = useLoad(async () => {
    const [replan, requests, exams, reflections, wq] = await Promise.all([
      loadPendingReplan(today), loadRequests(), loadExams(), isTeacher ? Promise.resolve([]) : loadReflections(), loadWrongQuestions(),
    ]);
    return { replan, requests, exams, reflections, wq };
  }, []);

  const byId = useMemo(() => new Map((week.data?.assignments ?? []).map((a) => [a.id, a])), [week.data]);
  const loadTasks = (week.data?.tasks ?? []).map((t) => ({ ...t, subject_code: byId.get(t.assignment_id)?.subject_code ?? "" }));
  const days = dayLoads(dateRange(start, end), loadTasks, capacity);
  const tasks = week.data?.tasks ?? [];
  const done = tasks.filter((t) => t.status === "done");
  const hard = done.filter((t) => t.difficulty === "hard");
  const overDays = days.filter((d) => d.overflow > 0);
  const cd = countdown(today, settings.exam_date, settings.school_year_start);

  const replanAll = side.data?.replan;
  const replanMap = new Map((replanAll?.assignments ?? []).map((a) => [a.id, a]));
  const replan = (replanAll?.tasks ?? []).filter((t) => !isTeacher || replanMap.get(t.assignment_id)?.teacher_id === profile!.id);
  const myAssignmentIds = new Set([...(week.data?.assignments ?? []), ...(replanAll?.assignments ?? [])].filter((a) => a.teacher_id === profile!.id).map((a) => a.id));
  const pendingRequests = (side.data?.requests ?? []).filter((r) => r.status === "pending" && (!isTeacher || myAssignmentIds.has(r.assignment_id) || r.from_user === profile!.id));
  const latest = side.data?.exams.exams[0];
  const latestResults = (side.data?.exams.results ?? []).filter((r) => r.exam_id === latest?.id);
  const sharedReflection = side.data?.reflections[0];

  return (
    <div>
      <PageTitle title={`Merhaba, ${profile!.display_name}`}
        sub={`${student ? `${student.display_name} için ` : ""}${cd.kind === "before" ? `sınava ${cd.days} gün var` : "sınav dönemi"}.`}
        action={isTeacher ? <Link href="/panel/odev-duzenle/" className="btn btn-primary"><Plus size={18} />Yeni ödev</Link> : undefined} />

      <div className="grid gap-x-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <Section title="Çalışma yükü" aside={
            <div className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStart(addDays(start, -7))} aria-label="Önceki hafta"><ChevronLeft size={18} /></button>
              <span className="text-sm text-mist">{formatDate(start)} – {formatDate(end)}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStart(addDays(start, 7))} aria-label="Sonraki hafta"><ChevronRight size={18} /></button>
            </div>}>
            {week.error && <ErrorNote>{week.error}</ErrorNote>}
            {!week.data ? <Loading /> : (
              <>
                <div className="panel p-4"><WeekLoad days={days} today={today} /></div>
                <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div className="panel px-2 py-3"><dt className="text-sm text-mist">Planlanan</dt><dd className="num text-2xl font-semibold">{tasks.length}</dd></div>
                  <div className="panel px-2 py-3"><dt className="text-sm text-mist">Tamamlanan</dt><dd className="num text-2xl font-semibold text-mint">{done.length}</dd></div>
                  <div className="panel px-2 py-3"><dt className="text-sm text-mist">Zorlandığı</dt><dd className="num text-2xl font-semibold">{hard.length}</dd></div>
                </dl>
                {overDays.length > 0 && (
                  <div className="mt-4"><Notice tone="warn">
                    Kapasiteyi aşan gün: {overDays.map((d) => `${dayShort(d.date)} (+${minutesText(d.overflow)})`).join(", ")}.
                    {isTeacher ? " Yeni ödevi bu günlerin dışına planlamayı düşünebilirsiniz." : " Öğretmenlere düzenleme talebi gönderebilirsiniz."}
                  </Notice></div>
                )}
                {hard.length > 0 && (
                  <ul className="mt-4 space-y-1 text-sm">
                    {hard.map((t) => { const a = byId.get(t.assignment_id); return a && (
                      <li key={t.id} className="flex items-center gap-2"><SubjectDot color={subject(a.subject_code).color} />
                        <span><b>{a.title}</b>, {formatDate(t.planned_date)}: {DIFFICULTY.hard.toLocaleLowerCase("tr-TR")}</span></li>
                    ); })}
                  </ul>
                )}
              </>
            )}
          </Section>

          <Section title="Yeniden planlanmayı bekleyenler">
            {!side.data ? <Loading /> : replan.length === 0 ? <p className="text-mist">Bekleyen görev yok.</p> : (
              <ul className="panel divide-y divide-line">
                {replan.map((t) => { const a = replanMap.get(t.assignment_id); return a && (
                  <li key={t.id}>
                    <Link href={`/panel/odev/?id=${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sky">
                      <SubjectDot color={subject(a.subject_code).color} />
                      <span className="flex-1"><span className="block font-bold">{a.title}</span>
                        <span className="text-sm text-mist">{formatDate(t.planned_date)}, {person(a.teacher_id)}. {t.status === "not_finished" && t.not_finished_reason ? REASONS[t.not_finished_reason] : "İşaretlenmedi"}</span></span>
                      <ChevronRight size={18} className="text-mist" />
                    </Link>
                  </li>
                ); })}
              </ul>
            )}
          </Section>
        </div>

        <div>
          {side.data && (() => {
            const qs = side.data.wq.questions;
            const asked = qs.filter((x) => x.status === "asked").length;
            const resolved = qs.filter((x) => x.status === "resolved").length;
            const learned = qs.filter((x) => x.status === "mastered" || x.status === "retained").length;
            if (qs.length === 0) return null;
            return (
              <Section title="Yanlış sorular" aside={<Link href="/panel/sorular/" className="text-sm font-bold text-iris">Tümü</Link>}>
                <Link href="/panel/sorular/" className="panel grid grid-cols-3 gap-2 px-4 py-4 text-center hover:border-iris">
                  <span><span className={`num block text-2xl font-semibold ${asked ? "text-amber" : ""}`}>{asked}</span><span className="text-sm text-mist">İnceleme bekliyor</span></span>
                  <span><span className={`num block text-2xl font-semibold ${resolved ? "text-amber" : ""}`}>{resolved}</span><span className="text-sm text-mist">Kontrol bekliyor</span></span>
                  <span><span className="num block text-2xl font-semibold text-mint">{learned}</span><span className="text-sm text-mist">Öğrenildi</span></span>
                </Link>
              </Section>
            );
          })()}

          <Section title="Son deneme" aside={<Link href="/panel/denemeler/" className="text-sm font-bold text-iris">Tümü</Link>}>
            {!side.data ? <Loading /> : !latest ? <p className="text-mist">Henüz deneme yok.</p> : (
              <div className="panel px-5 py-4">
                <Link href={`/panel/deneme/?id=${latest.id}`} className="font-bold hover:text-iris">{latest.title}</Link>
                <p className="text-sm text-mist">{formatDate(latest.exam_date, true)}</p>
                {latestResults.length > 0 && (
                  <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {[...latestResults].sort((a, b) => subject(a.subject_code).sort - subject(b.subject_code).sort).map((r) => (
                      <li key={r.subject_code} className="flex items-center gap-2"><SubjectDot color={subject(r.subject_code).color} />
                        <span className="flex-1">{subject(r.subject_code).label}</span><span className="num font-semibold">{Number(r.net).toLocaleString("tr-TR")}</span></li>
                    ))}
                  </ul>
                )}
                <div className="mt-3"><OpenPdf path={latest.pdf_path} /></div>
              </div>
            )}
          </Section>

          <Section title="Bekleyen talepler" aside={<Link href="/panel/talepler/" className="text-sm font-bold text-iris">Tümü</Link>}>
            {!side.data ? <Loading /> : pendingRequests.length === 0 ? <p className="text-mist">Bekleyen talep yok.</p> : (
              <ul className="space-y-2">
                {pendingRequests.slice(0, 4).map((r) => (
                  <li key={r.id} className="panel px-4 py-3 text-sm">
                    <b>{REQUEST_KINDS[r.kind]}</b> <span className="text-mist">({person(r.from_user)})</span>
                    <p className="mt-0.5">{r.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {!isTeacher && sharedReflection && (
            <Section title="Haftanın notu" aside={<span className="text-sm text-mist">{formatDate(sharedReflection.week_start)} haftası</span>}>
              <div className="panel space-y-2 px-5 py-4 text-sm">
                {sharedReflection.best_thing && <p><span className="text-mist">En iyi giden: </span>{sharedReflection.best_thing}</p>}
                {sharedReflection.change_next && <p><span className="text-mist">Farklı yapmak istediği: </span>{sharedReflection.change_next}</p>}
              </div>
            </Section>
          )}

          <KudosBox name={student?.display_name ?? "öğrenci"} />
        </div>
      </div>
    </div>
  );
}

function KudosBox({ name }: { name: string }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setError(null);
    try {
      await sendKudos(text);
      setText("");
      setState("sent");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <Section title="Tebrik notu bırak">
      <div className="panel space-y-3 px-5 py-4">
        <p className="text-sm text-mist">{name} ana sayfasında görür. Kısa ve içten bir cümle yeter; eleştiri için yüz yüze konuşmak daha iyidir.</p>
        <textarea className="field min-h-20" maxLength={200} value={text} onChange={(e) => { setText(e.target.value); setState("idle"); }}
          placeholder="Bu hafta matematikte çok emek verdin…" />
        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center gap-3">
          <button type="button" className="btn btn-primary btn-sm" disabled={!text.trim()} onClick={() => void send()}>Notu gönder</button>
          {state === "sent" && <span className="text-sm text-mint">Gönderildi.</span>}
        </div>
      </div>
    </Section>
  );
}
