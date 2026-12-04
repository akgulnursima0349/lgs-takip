"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useBase } from "@/components/base";
import { TrendWord } from "@/components/trend-word";
import { GrowingTree } from "@/components/tree";
import { sortTasks, TaskRow } from "@/components/task-row";
import { ErrorNote, Loading, minutesText } from "@/components/ui";
import { loadAssignmentsBetween, loadDueReviews, loadEffort, loadExams, loadKudos, loadQuotes, loadTargets, markKudosSeen, reorderTasks } from "@/lib/data";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { countdown } from "@/modules/motivation/countdown";
import { quoteOfDay } from "@/modules/motivation/quote";
import { approach, approachSentence } from "@/modules/motivation/target";
import { bloom, effortPoints, effortText, flowerCount, growth, stageName } from "@/modules/motivation/growth";
import { capacityFor } from "@/modules/planning/load";
import { formatDate, dayName, todayIstanbul } from "@/modules/planning/dates";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "numeric", hour12: false }).format(new Date()));
  return h < 5 ? "İyi geceler" : h < 12 ? "Günaydın" : h < 18 ? "İyi günler" : "İyi akşamlar";
}

export default function TodayPage() {
  const { profile } = useSession();
  const { settings, capacity, person, subject } = useBase();
  const today = todayIstanbul();

  const tasksQ = useLoad(() => loadAssignmentsBetween(today, today), [today]);
  const reviewsQ = useLoad(() => loadDueReviews(today), [today]);
  const motQ = useLoad(async () => {
    const [quotes, targets, ex, kudos, effort] = await Promise.all([loadQuotes(), loadTargets(), loadExams(), loadKudos(5), loadEffort()]);
    return { quotes, targets, exams: ex.exams, kudos, effort };
  }, []);

  const byId = useMemo(() => new Map((tasksQ.data?.assignments ?? []).map((a) => [a.id, a])), [tasksQ.data]);
  const tasks = useMemo(() => sortTasks(tasksQ.data?.tasks ?? [], byId), [tasksQ.data, byId]);
  const rest = capacityFor(capacity, today).is_rest_day;
  const cd = countdown(today, settings.exam_date, settings.school_year_start);
  const quote = motQ.data && settings.show_quote ? quoteOfDay(motQ.data.quotes, today, settings.exam_date) : null;
  const primary = motQ.data?.targets.find((t) => t.is_primary) ?? null;
  const ap = approach((motQ.data?.exams ?? []).map((e) => ({ date: e.exam_date, score: e.score })), primary?.last_year_base_score ?? null);
  const effort = motQ.data?.effort ?? { doneTasks: 0, learnedQuestions: 0, reflections: 0 };
  const g = growth(effortPoints(effort));
  const flowers = flowerCount(bloom((motQ.data?.exams ?? []).map((e) => ({ date: e.exam_date, score: e.score === null ? null : Number(e.score) })), primary?.last_year_base_score ?? null));
  const unseen = (motQ.data?.kudos ?? []).filter((k) => !k.seen_at);
  const left = tasks.filter((t) => t.status === "todo").reduce((a, t) => a + t.estimated_minutes, 0);
  const doneCount = tasks.filter((t) => t.status === "done").length;

  async function move(index: number, dir: -1 | 1) {
    const open = tasks.filter((t) => t.status !== "done");
    const ids = open.map((t) => t.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    await reorderTasks(ids);
    await tasksQ.reload();
  }

  return (
    <div>
      <header className="mb-5">
        <p className="text-mist">{dayName(today)}, {formatDate(today)}</p>
        <h1 className="mt-0.5 text-[2rem] font-semibold">{greeting()}, {profile?.display_name}</h1>
        {quote && (
          <figure className="mt-3 max-w-[34ch]">
            <blockquote className="text-[1.0625rem] italic leading-snug text-ink/80">{quote.text}</blockquote>
            {quote.author && <figcaption className="mt-1 text-sm text-mist">{quote.author}</figcaption>}
          </figure>
        )}
      </header>

      {/* Sayaç ve büyüyen ağaç: sayfanın tek "gösterişli" yeri */}
      <Link href="/ogrenci/hedef/" className="relative mb-8 block overflow-hidden rounded-[28px] bg-gradient-to-b from-[#e8efff] to-[#f1f9ef] px-5 pb-4 pt-5 ring-1 ring-line">
        <div className="flex items-start justify-between gap-3">
          {settings.show_countdown && cd.kind !== "after" ? (
            <div>
              {cd.kind === "today" ? (
                <p className="font-display text-3xl font-semibold">Bugün senin günün.</p>
              ) : (
                <>
                  <p className="num text-[4.5rem] font-bold leading-[0.9] text-ink">{cd.days}</p>
                  <p className="mt-1 font-bold text-mist">gün var</p>
                </>
              )}
            </div>
          ) : (
            <p className="font-display text-2xl font-semibold">Ağacın</p>
          )}
          <div className="max-w-[55%] text-right">
            <p className="text-sm text-mist">Hedefin</p>
            <p className="font-display text-lg font-semibold leading-tight">{primary?.name ?? "Henüz seçmedin"}</p>
            <div className="mt-1.5"><TrendWord approach={ap} forStudent /></div>
          </div>
        </div>
        <div className="mx-auto -mt-2 max-w-[300px]">
          <GrowingTree growth={g} flowers={flowers} />
        </div>
        <p className="text-sm text-ink/80">
          <b>{stageName(g)}.</b> {effortText(effort)}
        </p>
        <p className="mt-1 text-sm text-ink/70">{primary ? approachSentence(ap, primary.last_year_base_score, settings.show_rankings_to_student) : "Hedef liseni yazmak için dokun; yaklaştıkça ağacın çiçek açar."}</p>
      </Link>

      {unseen.length > 0 && (
        <section className="mb-8 rounded-2xl bg-sun-soft px-5 py-4">
          {unseen.map((k) => (
            <p key={k.id} className="mb-2 last:mb-0"><span className="text-ink">“{k.message}”</span> <span className="text-sm text-mist">{person(k.from_user)}</span></p>
          ))}
          <button type="button" className="btn btn-ghost btn-sm mt-1 -ml-2" onClick={() => void markKudosSeen().then(motQ.reload)}>Teşekkürler</button>
        </section>
      )}

      <section>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Bugün</h2>
          {tasks.length > 0 && <p className="text-sm text-mist">{doneCount}/{tasks.length} tamam{left > 0 ? `, yaklaşık ${minutesText(left)} kaldı` : ""}</p>}
        </div>
        {tasksQ.error && <ErrorNote>{tasksQ.error}</ErrorNote>}
        {tasksQ.loading && !tasksQ.data ? <Loading /> : rest && tasks.length === 0 ? (
          <p className="rounded-2xl bg-mint-soft px-5 py-5 text-mint">Bugün dinlenme günün. Kendine iyi bak.</p>
        ) : tasks.length === 0 ? (
          <p className="py-4 text-mist">Bugün için planlanmış görev yok. İstersen kitap okuyabilir ya da dinlenebilirsin.</p>
        ) : (
          <ul>
            {tasks.map((t) => {
              const openIdx = tasks.filter((x) => x.status !== "done").findIndex((x) => x.id === t.id);
              const openCount = tasks.filter((x) => x.status !== "done").length;
              return (
                <TaskRow key={t.id} task={t} assignment={byId.get(t.assignment_id)!} onChanged={() => void tasksQ.reload()}
                  onMove={openCount > 1 ? (d) => void move(openIdx, d) : undefined} canUp={openIdx > 0} canDown={openIdx < openCount - 1} />
              );
            })}
          </ul>
        )}
        {tasks.length > 0 && doneCount === tasks.length && (
          <p className="mt-4 rounded-2xl bg-mint-soft px-5 py-4 text-mint">Bugünün hepsi tamam. Gerisi dinlenmek.</p>
        )}
      </section>

      {reviewsQ.data && reviewsQ.data.reviews.length > 0 && (
        <section className="mt-8">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="text-xl font-semibold">Tekrar zamanı</h2>
            <p className="text-sm text-mist">{reviewsQ.data.reviews.length} soru</p>
          </div>
          <p className="mb-2 text-sm text-mist">Daha önce öğrendiğin sorular. Bakmadan yeniden çöz, kalıcı olsun.</p>
          <ul>
            {reviewsQ.data.reviews.map((r) => {
              const w = reviewsQ.data!.questions.find((x) => x.id === r.wrong_question_id);
              if (!w) return null;
              const s = subject(w.subject_code);
              return (
                <li key={r.id} className="border-b border-line last:border-b-0">
                  <Link href={`/ogrenci/soru/?id=${w.id}`} className="flex items-center gap-3 py-3">
                    <span aria-hidden className="h-10 w-1 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="flex-1">
                      <span className="block font-bold">{w.question_no ? `${s.label} ${w.question_no}. soru` : w.source_note ?? `${s.label} sorusu`}</span>
                      <span className="block text-sm text-mist">{r.step}. tekrar</span>
                    </span>
                    <span className="btn btn-quiet btn-sm">Çöz</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
