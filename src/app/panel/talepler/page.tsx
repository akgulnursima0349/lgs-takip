"use client";

import Link from "next/link";
import { useState } from "react";
import { useBase } from "@/components/base";
import { RequestLine } from "@/components/requests";
import { Empty, ErrorNote, Loading, PageTitle, Section } from "@/components/ui";
import { loadActiveAssignments, loadRequests, respondRequest, withdrawRequest } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import type { Assignment, CoordinationRequest } from "@/lib/types";

export default function RequestsPage() {
  const { profile } = useSession();
  const { subject } = useBase();
  const q = useLoad(async () => {
    const [requests, active] = await Promise.all([loadRequests(), loadActiveAssignments("2000-01-01")]);
    return { requests, assignments: new Map(active.assignments.map((a) => [a.id, a])) };
  }, []);
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { requests, assignments } = q.data;
  const incoming = requests.filter((r) => assignments.get(r.assignment_id)?.teacher_id === profile!.id);
  const sent = requests.filter((r) => r.from_user === profile!.id);
  const rest = requests.filter((r) => !incoming.includes(r) && !sent.includes(r));
  const title = (a?: Assignment) => a ? <Link href={`/panel/odev/?id=${a.id}`} className="hover:text-iris">{subject(a.subject_code).label}: {a.title}</Link> : "Silinmiş ödev";

  return (
    <div className="max-w-3xl">
      <PageTitle title="Talepler" sub="Öğretmenler ve veliler, bir ödevin planı için ödevin sahibine öneride bulunabilir. Değişikliği yalnızca ödevin sahibi yapar." />
      {profile!.role === "teacher" && (
        <Section title="Ödevlerinize gelenler">
          {incoming.length === 0 ? <Empty>Size gelen talep yok.</Empty> : (
            <ul className="space-y-2">{incoming.map((r) => (
              <RequestLine key={r.id} r={r} title={title(assignments.get(r.assignment_id))}>
                {r.status === "pending" && <Respond r={r} onDone={() => void q.reload()} />}
              </RequestLine>
            ))}</ul>
          )}
        </Section>
      )}
      <Section title="Gönderdikleriniz">
        {sent.length === 0 ? <Empty>Henüz talep göndermediniz. Bir ödevin sayfasından “Düzenleme talep et” ile gönderebilirsiniz.</Empty> : (
          <ul className="space-y-2">{sent.map((r) => (
            <RequestLine key={r.id} r={r} title={title(assignments.get(r.assignment_id))}>
              {r.status === "pending" && <button type="button" className="btn btn-ghost btn-sm mt-2 -ml-2" onClick={() => void withdrawRequest(r.id).then(q.reload)}>Geri çek</button>}
            </RequestLine>
          ))}</ul>
        )}
      </Section>
      {rest.length > 0 && (
        <Section title="Diğer talepler">
          <ul className="space-y-2">{rest.map((r) => <RequestLine key={r.id} r={r} title={title(assignments.get(r.assignment_id))} />)}</ul>
        </Section>
      )}
      <p className="hint">Son 100 talep gösterilir.</p>
    </div>
  );
}

function Respond({ r, onDone }: { r: CoordinationRequest; onDone: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function send(status: "accepted" | "declined") {
    try { await respondRequest(r.id, status, text); onDone(); } catch (e) { setError(errorText(e)); }
  }
  return (
    <div className="mt-3 space-y-2">
      <textarea className="field min-h-16" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Kısa yanıt (isteğe bağlı)" />
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void send("accepted")}>Kabul et</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => void send("declined")}>Kabul etme</button>
      </div>
      <p className="hint">Kabul ettiyseniz ödevi düzenlemeyi unutmayın; talep ödevi kendiliğinden değiştirmez.</p>
    </div>
  );
}
