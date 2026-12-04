"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useBase } from "@/components/base";
import { sortTasks, TaskRow } from "@/components/task-row";
import { ErrorNote, Loading, minutesText } from "@/components/ui";
import { loadAssignmentsBetween } from "@/lib/data";
import { useLoad } from "@/lib/use-load";
import { capacityFor } from "@/modules/planning/load";
import { addDays, dateRange, dayName, formatDate, todayIstanbul, weekStart } from "@/modules/planning/dates";

export default function WeekPage() {
  const { capacity } = useBase();
  const today = todayIstanbul();
  const [start, setStart] = useState(weekStart(today));
  const end = addDays(start, 6);
  const q = useLoad(() => loadAssignmentsBetween(start, end), [start]);
  const byId = useMemo(() => new Map((q.data?.assignments ?? []).map((a) => [a.id, a])), [q.data]);
  const days = dateRange(start, end);
  const all = q.data?.tasks ?? [];
  const done = all.filter((t) => t.status === "done").length;

  return (
    <div>
      <header className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-semibold">Hafta</h1>
          <p className="mt-1 text-mist">{formatDate(start)} – {formatDate(end)}{all.length ? `, ${done} görevi tamamladın` : ""}</p>
        </div>
        <div className="flex gap-1">
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setStart(addDays(start, -7))} aria-label="Önceki hafta"><ChevronLeft size={18} /></button>
          {start !== weekStart(today) && <button type="button" className="btn btn-quiet btn-sm" onClick={() => setStart(weekStart(today))}>Bu hafta</button>}
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setStart(addDays(start, 7))} aria-label="Sonraki hafta"><ChevronRight size={18} /></button>
        </div>
      </header>
      {q.error && <ErrorNote>{q.error}</ErrorNote>}
      {q.loading && !q.data ? <Loading /> : (
        <ol className="space-y-5">
          {days.map((d) => {
            const list = sortTasks(all.filter((t) => t.planned_date === d), byId);
            const rest = capacityFor(capacity, d).is_rest_day;
            const mins = list.reduce((a, t) => a + t.estimated_minutes, 0);
            const allDone = list.length > 0 && list.every((t) => t.status === "done");
            return (
              <li key={d}>
                <div className="flex items-baseline justify-between border-b border-line pb-1">
                  <h2 className={`text-lg font-semibold ${d === today ? "text-iris" : ""}`}>
                    {dayName(d)} <span className="font-sans text-base font-normal text-mist">{formatDate(d)}</span>
                  </h2>
                  <span className="flex items-center gap-1 text-sm text-mist">
                    {allDone && <Check size={16} className="text-mint" />}
                    {rest ? "Dinlenme günü" : list.length ? minutesText(mins) : "Görev yok"}
                  </span>
                </div>
                {list.length > 0 ? (
                  <ul>{list.map((t) => <TaskRow key={t.id} task={t} assignment={byId.get(t.assignment_id)!} onChanged={() => void q.reload()} />)}</ul>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
