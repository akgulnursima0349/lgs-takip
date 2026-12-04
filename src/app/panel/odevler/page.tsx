"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { useBase } from "@/components/base";
import { Empty, ErrorNote, Loading, PageTitle, SubjectDot } from "@/components/ui";
import { loadActiveAssignments } from "@/lib/data";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PRIORITY } from "@/lib/types";
import { formatDate, todayIstanbul } from "@/modules/planning/dates";

export default function AssignmentsPage() {
  const { profile } = useSession();
  const { subject, person } = useBase();
  const today = todayIstanbul();
  const isTeacher = profile!.role === "teacher";
  const [onlyMine, setOnlyMine] = useState(false);
  const q = useLoad(() => loadActiveAssignments(today), [today]);
  const list = (q.data?.assignments ?? []).filter((a) => !onlyMine || a.teacher_id === profile!.id)
    .sort((a, b) => subject(a.subject_code).sort - subject(b.subject_code).sort || (a.due_date < b.due_date ? -1 : 1));

  return (
    <div>
      <PageTitle title="Ödevler" sub="Teslim tarihi geçmemiş bütün ödevler. Diğer branşların ödevlerini görebilir, düzenleme için talep gönderebilirsiniz."
        action={isTeacher ? <Link href="/panel/odev-duzenle/" className="btn btn-primary"><Plus size={18} />Yeni ödev</Link> : undefined} />
      {isTeacher && (
        <div className="mb-4 flex gap-1.5">
          <button type="button" onClick={() => setOnlyMine(false)} className={`rounded-full px-3 py-1 text-sm font-bold ${!onlyMine ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>Hepsi</button>
          <button type="button" onClick={() => setOnlyMine(true)} className={`rounded-full px-3 py-1 text-sm font-bold ${onlyMine ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>Benim verdiklerim</button>
        </div>
      )}
      {q.error && <ErrorNote>{q.error}</ErrorNote>}
      {!q.data ? <Loading /> : list.length === 0 ? <Empty>Aktif ödev yok.</Empty> : (
        <ul className="panel divide-y divide-line">
          {list.map((a) => {
            const ts = q.data!.tasks.filter((t) => t.assignment_id === a.id);
            const done = ts.filter((t) => t.status === "done").length;
            return (
              <li key={a.id}>
                <Link href={`/panel/odev/?id=${a.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-sky">
                  <SubjectDot color={subject(a.subject_code).color} className="size-3" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{a.title}</span>
                    <span className="block text-sm text-mist">{subject(a.subject_code).label}, {person(a.teacher_id)}. Teslim {formatDate(a.due_date)}{a.priority !== "normal" ? `, ${PRIORITY[a.priority].toLocaleLowerCase("tr-TR")}` : ""}</span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="num block font-semibold">{done}/{ts.length}</span>
                    {a.teacher_checked_at ? <span className="inline-flex items-center gap-1 text-mint"><CheckCircle2 size={14} />Kontrol edildi</span> : <span className="text-mist">gün tamam</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
