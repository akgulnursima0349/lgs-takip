"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { setTaskStatus } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { DIFFICULTY, PRIORITY, REASONS, type Assignment, type Task } from "@/lib/types";
import { useBase } from "./base";
import { ErrorNote, Sheet, minutesText } from "./ui";

/** Öğrencinin görev satırı. "Bitiremedim" ceza değil, öğretmene giden bir yük bilgisidir (P3). */
export function TaskRow({ task, assignment, onChanged, onMove, canUp, canDown }: {
  task: Task; assignment: Assignment; onChanged: () => void;
  onMove?: (dir: -1 | 1) => void; canUp?: boolean; canDown?: boolean;
}) {
  const { subject, person } = useBase();
  const s = subject(assignment.subject_code);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"how" | "why">("how");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = task.status === "done";
  const notFinished = task.status === "not_finished";

  async function save(status: Task["status"], difficulty: Task["difficulty"], reason: Task["not_finished_reason"]) {
    setBusy(true);
    setError(null);
    try {
      await setTaskStatus(task.id, status, difficulty, reason);
      setOpen(false);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const meta = [s.label, task.question_count ? `${task.question_count} soru` : null, minutesText(task.estimated_minutes)].filter(Boolean).join(", ");

  return (
    <li className="flex items-stretch gap-3 border-b border-line py-3 last:border-b-0">
      <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ background: s.color }} />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setStep("how"); setOpen(true); }}>
        <span className={`block font-bold ${done ? "text-mist line-through decoration-mist/50" : ""}`}>{assignment.title}</span>
        <span className="block text-sm text-mist">{meta}</span>
        {done && task.difficulty && <span className="mt-1 inline-block text-sm text-mint">{DIFFICULTY[task.difficulty]}</span>}
        {notFinished && task.not_finished_reason && (
          <span className="mt-1 inline-block text-sm text-mist">Öğretmenine iletildi: {REASONS[task.not_finished_reason].toLocaleLowerCase("tr-TR")}</span>
        )}
      </button>
      {onMove && !done && (
        <span className="flex flex-col justify-center">
          <button type="button" className="text-mist disabled:opacity-25" disabled={!canUp} onClick={() => onMove(-1)} aria-label="Yukarı taşı"><ChevronUp size={18} /></button>
          <button type="button" className="text-mist disabled:opacity-25" disabled={!canDown} onClick={() => onMove(1)} aria-label="Aşağı taşı"><ChevronDown size={18} /></button>
        </span>
      )}
      <button type="button" onClick={() => { setStep("how"); setOpen(true); }}
        aria-label={done ? "Tamamlandı, değiştir" : "Tamamla"}
        className={`grid size-10 shrink-0 place-items-center self-center rounded-full border-2 ${done ? "border-mint bg-mint text-white" : "border-line text-transparent hover:border-iris"}`}>
        <Check size={20} strokeWidth={3} />
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={assignment.title}>
        <p className="text-mist">{meta}{assignment.source ? `. ${assignment.source}` : ""}</p>
        <p className="mt-1 text-sm text-mist">{person(assignment.teacher_id)}, {PRIORITY[assignment.priority].toLocaleLowerCase("tr-TR")}</p>
        {assignment.description && <p className="mt-3 rounded-xl bg-sky px-4 py-3">{assignment.description}</p>}
        {assignment.teacher_checked_at && (
          <p className="mt-3 rounded-xl bg-mint-soft px-4 py-3 text-mint">Öğretmenin kontrol etti{assignment.teacher_note ? `: “${assignment.teacher_note}”` : "."}</p>
        )}
        <div className="mt-5"><ErrorNote>{error}</ErrorNote></div>

        {step === "how" ? (
          <>
            <h3 className="mt-4 font-display text-lg font-semibold">Yaptın mı? Nasıldı?</h3>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(Object.keys(DIFFICULTY) as (keyof typeof DIFFICULTY)[]).map((d) => (
                <button key={d} type="button" disabled={busy} onClick={() => void save("done", d, null)}
                  className={`rounded-2xl border px-2 py-4 font-bold ${task.difficulty === d ? "border-mint bg-mint-soft text-mint" : "border-line hover:border-iris"}`}>
                  {DIFFICULTY[d]}
                </button>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="btn btn-quiet" onClick={() => setStep("why")}>Bitiremedim</button>
              {(done || notFinished) && (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void save("todo", null, null)}>İşareti kaldır</button>
              )}
            </div>
          </>
        ) : (
          <>
            <h3 className="mt-4 font-display text-lg font-semibold">Sorun değil. Ne oldu?</h3>
            <p className="mt-1 text-sm text-mist">Cevabın öğretmenine iletilir; planı buna göre birlikte düzenlersiniz.</p>
            <div className="mt-3 grid gap-2">
              {(Object.keys(REASONS) as (keyof typeof REASONS)[]).map((r) => (
                <button key={r} type="button" disabled={busy} onClick={() => void save("not_finished", null, r)}
                  className="rounded-2xl border border-line px-4 py-3 text-left font-bold hover:border-iris">{REASONS[r]}</button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost mt-3" onClick={() => setStep("how")}>Geri</button>
          </>
        )}
      </Sheet>
    </li>
  );
}

/** Öğrencinin kendi belirlediği sıra, yoksa öncelik ve ders sırası */
export function sortTasks(tasks: Task[], byId: Map<string, Assignment>) {
  const pr = { high: 0, normal: 1, low: 2 } as const;
  return [...tasks].sort((a, b) => {
    const ao = a.student_order ?? 999, bo = b.student_order ?? 999;
    if (ao !== bo) return ao - bo;
    const aa = byId.get(a.assignment_id), ba = byId.get(b.assignment_id);
    return (pr[aa?.priority ?? "normal"] - pr[ba?.priority ?? "normal"]) || (aa?.title ?? "").localeCompare(ba?.title ?? "", "tr");
  });
}
