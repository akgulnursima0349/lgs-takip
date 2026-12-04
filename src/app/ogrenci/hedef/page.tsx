"use client";

import Link from "next/link";
import { useState } from "react";
import { Flag, Pencil, Plus } from "lucide-react";
import { useBase } from "@/components/base";
import { TrendWord } from "@/components/trend-word";
import { GrowingTree } from "@/components/tree";
import { ErrorNote, Field, Loading, PageTitle, Section, Sheet, Toggle } from "@/components/ui";
import { deleteTarget, loadEffort, loadExams, loadTargets, saveTarget } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";
import type { TargetSchool } from "@/lib/types";
import { countdown } from "@/modules/motivation/countdown";
import { approach, approachSentence } from "@/modules/motivation/target";
import { bloom, effortPoints, effortText, flowerCount, growth, stageName } from "@/modules/motivation/growth";
import { todayIstanbul } from "@/modules/planning/dates";

export default function TargetPage() {
  const { settings } = useBase();
  const q = useLoad(async () => {
    const [targets, ex, effort] = await Promise.all([loadTargets(), loadExams(), loadEffort()]);
    return { targets, exams: ex.exams, effort };
  }, []);
  const [edit, setEdit] = useState<TargetSchool | "new" | null>(null);
  if (q.error) return <ErrorNote>{q.error}</ErrorNote>;
  if (!q.data) return <Loading />;
  const { targets, exams, effort } = q.data;
  const primary = targets.find((t) => t.is_primary) ?? null;
  const ap = approach(exams.map((e) => ({ date: e.exam_date, score: e.score === null ? null : Number(e.score) })), primary?.last_year_base_score ?? null);
  const g = growth(effortPoints(effort));
  const flowers = flowerCount(bloom(exams.map((e) => ({ date: e.exam_date, score: e.score === null ? null : Number(e.score) })), primary?.last_year_base_score ?? null));
  const cd = countdown(todayIstanbul(), settings.exam_date, settings.school_year_start);

  return (
    <div>
      <Link href="/ogrenci/ben/" className="btn btn-ghost btn-sm -ml-2 mb-3">Geri</Link>
      <PageTitle title="Ağacım" sub={cd.kind === "before" ? `Sınava ${cd.days} gün var.` : undefined} />
      <div className="mb-8 rounded-[28px] bg-gradient-to-b from-[#e8efff] to-[#f1f9ef] px-5 py-5 ring-1 ring-line">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-2xl font-semibold leading-tight">{primary?.name ?? "Hedefini yaz"}</p>
          <TrendWord approach={ap} forStudent />
        </div>
        <div className="mx-auto max-w-[420px]"><GrowingTree growth={g} flowers={flowers} /></div>
        <p className="text-ink/80"><b>{stageName(g)}.</b> {effortText(effort)}</p>
        <p className="mt-1 text-ink/80">{approachSentence(ap, primary?.last_year_base_score ?? null, settings.show_rankings_to_student)}</p>
        <ul className="mt-4 space-y-1 text-sm text-ink/70">
          <li><b>Yapraklar ve dallar</b> emeğinle büyür: tamamladığın her görev, öğrendiğin her yanlış soru ve yazdığın her haftalık not. Ağacın hiç küçülmez.</li>
          <li><b>Çiçekler</b> denemelerin hedefine yaklaştıkça açar. Bir deneme kötü geçse de açan çiçek solmaz.</li>
        </ul>
        <p className="hint mt-3">Deneme puanları yayınevine göre değişir ve LGS puanıyla birebir aynı değildir. Çiçekler bir pusula, kesin bir tahmin değil.</p>
      </div>

      <Section title="Hedef liselerim" aside={targets.length < 3 ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEdit("new")}><Plus size={16} />Lise ekle</button> : undefined}>
        <p className="mb-3 text-sm text-mist">Bir ana hedef ve en fazla iki yakın hedef yazabilirsin. Yakın hedefler yolundaki basamaklardır.</p>
        {targets.length === 0 ? (
          <button type="button" className="btn btn-primary" onClick={() => setEdit("new")}><Flag size={18} />Ana hedefimi yaz</button>
        ) : (
          <ul className="panel divide-y divide-line">
            {targets.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <span className={`grid size-9 place-items-center rounded-full ${t.is_primary ? "bg-sun text-ink" : "bg-sun-soft text-amber"}`}><Flag size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{t.name}</span>
                  <span className="block text-sm text-mist">
                    {t.is_primary ? "Ana hedef" : "Yakın hedef"}
                    {t.last_year_base_score !== null ? `, geçen yıl taban ${Number(t.last_year_base_score).toLocaleString("tr-TR")}` : ""}
                    {t.last_year_percentile !== null ? `, %${Number(t.last_year_percentile).toLocaleString("tr-TR")}` : ""}
                  </span>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(t)} aria-label={`${t.name} düzenle`}><Pencil size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Hedef lise ekle" : "Hedefi düzenle"}>
        {edit !== null && <TargetForm target={edit === "new" ? null : edit} firstOne={targets.length === 0}
          onDone={() => { setEdit(null); void q.reload(); }} />}
      </Sheet>
    </div>
  );
}

function TargetForm({ target, firstOne, onDone }: { target: TargetSchool | null; firstOne: boolean; onDone: () => void }) {
  const [name, setName] = useState(target?.name ?? "");
  const [primary, setPrimary] = useState(target?.is_primary ?? firstOne);
  const [base, setBase] = useState(target?.last_year_base_score?.toString() ?? "");
  const [pct, setPct] = useState(target?.last_year_percentile?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : null);

  async function save() {
    if (!name.trim()) return setError("Lisenin adını yaz.");
    try {
      await saveTarget({ id: target?.id ?? null, name, is_primary: primary, base: num(base), pct: num(pct), note: "" });
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <div className="space-y-4">
      <Field label="Lisenin adı"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Geçen yılki taban puanı" hint="MEB yerleştirme tablosundan."><input className="field" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} /></Field>
        <Field label="Yüzdelik dilim" hint="İsteğe bağlı."><input className="field" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
      </div>
      <Toggle checked={primary} onChange={setPrimary} label="Ana hedefim" hint="Yolun sonundaki bayrak bu lise olur." />
      <ErrorNote>{error}</ErrorNote>
      <div className="flex justify-between gap-2">
        <button type="button" className="btn btn-primary" onClick={() => void save()}>Kaydet</button>
        {target && <button type="button" className="btn btn-ghost" onClick={() => void deleteTarget(target.id).then(onDone, (e) => setError(errorText(e)))}>Listeden çıkar</button>}
      </div>
    </div>
  );
}
