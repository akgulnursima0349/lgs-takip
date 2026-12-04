"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import { createExam, findExamBySha, removePdf, uploadPdf } from "@/lib/data";
import { sha256Hex } from "@/lib/hash";
import { errorText } from "@/lib/supabase";
import type { Exam } from "@/lib/types";
import type { ParsedExam } from "@/modules/exams/okulizyon/types";
import { useBase } from "./base";
import { ErrorNote, Field, Notice, PageTitle, SubjectDot } from "./ui";

const MAX_BYTES = 10 * 1024 * 1024;
type Mode = "parsed" | "manual" | "pdf_only";
type Row = { correct: string; wrong: string };

export function ExamUpload({ base }: { base: string }) {
  const { subjects } = useBase();
  const router = useRouter();
  const [file, setFile] = useState<{ bytes: Uint8Array; sha: string; name: string } | null>(null);
  const [dup, setDup] = useState<Exam | null>(null);
  const [parsed, setParsed] = useState<ParsedExam | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("pdf_only");
  const [title, setTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [date, setDate] = useState("");
  const [score, setScore] = useState("");
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(f: File | undefined) {
    setError(null); setDup(null); setParsed(null); setParseError(null); setFile(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError("Dosya 10 MB'tan büyük. Deneme sonuç belgesi genellikle çok daha küçüktür.");
    const bytes = new Uint8Array(await f.arrayBuffer());
    const { looksLikePdf, parseOkulizyonPdf } = await import("@/modules/exams/okulizyon");
    if (!looksLikePdf(bytes)) return setError("Bu dosya bir PDF değil ya da eksik indirilmiş.");
    setBusy(true);
    try {
      const sha = await sha256Hex(bytes);
      const existing = await findExamBySha(sha);
      if (existing) { setDup(existing); return; }
      setFile({ bytes, sha, name: f.name });
      setTitle(f.name.replace(/\.pdf$/i, ""));
      const r = await parseOkulizyonPdf(bytes);
      if (r.ok) {
        setParsed(r.exam);
        setMode("parsed");
        setTitle(r.exam.title);
        setPublisher(r.exam.publisherGuess ?? "");
        setScore(r.exam.score !== null ? String(r.exam.score) : "");
      } else {
        setParseError(r.message);
        setMode("manual");
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!file) return;
    setError(null);
    if (!title.trim()) return setError("Deneme adını yazın.");
    if (!date) return setError("Denemenin yapıldığı tarihi seçin.");
    const subjectsPayload: unknown[] = [];
    if (mode === "parsed" && parsed) {
      for (const s of parsed.subjects) subjectsPayload.push({ code: s.code, correct: s.correct, wrong: s.wrong, wrong_questions: s.wrongQuestions, blank_questions: s.blankQuestions });
    } else if (mode === "manual") {
      for (const s of subjects) {
        const r = rows[s.code];
        if (!r || (r.correct === "" && r.wrong === "")) continue;
        const c = Number(r.correct || 0), w = Number(r.wrong || 0);
        if (!Number.isInteger(c) || !Number.isInteger(w) || c < 0 || w < 0 || c + w > s.lgs_questions)
          return setError(`${s.label}: doğru ve yanlış toplamı ${s.lgs_questions} soruyu aşamaz.`);
        subjectsPayload.push({ code: s.code, correct: c, wrong: w });
      }
      if (subjectsPayload.length === 0) return setError("En az bir dersin doğru ve yanlış sayısını girin ya da yalnızca PDF olarak kaydedin.");
    }
    const path = `exams/${file.sha}.pdf`;
    setBusy(true);
    let uploaded = false;
    try {
      await uploadPdf(path, new Blob([file.bytes as BlobPart], { type: "application/pdf" }));
      uploaded = true;
      const id = await createExam({
        title: title.trim(), publisher: publisher.trim(), exam_date: date, pdf_path: path, pdf_sha256: file.sha, entry_mode: mode,
        parser_version: parsed?.parser ?? null,
        score: score.trim() ? Number(score.replace(",", ".")) : null,
        general_rank: mode === "parsed" ? parsed?.rankings.genel?.rank ?? null : null,
        general_participants: mode === "parsed" ? parsed?.rankings.genel?.participants ?? null : null,
        subjects: subjectsPayload,
        outcomes: mode === "parsed" ? parsed!.outcomes.map((o) => ({
          subject_code: o.subjectCode, row_no: o.rowNo, text: o.text, questions: o.questionCount, correct: o.correct, wrong: o.wrong,
          success_pct: o.successPct,
          is_consistent: !parsed!.warnings.some((w) => (w.code === "OUTCOME_SUM_MISMATCH" || w.code === "OUTCOME_ROW_UNREADABLE") && w.subject === o.subjectCode),
        })) : [],
      });
      router.replace(`${base}deneme/?id=${id}`);
    } catch (e) {
      if (uploaded) await removePdf(path).catch(() => undefined);
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <Link href={`${base}denemeler/`} className="btn btn-ghost btn-sm -ml-2 mb-3">Denemelere dön</Link>
      <PageTitle title="Deneme yükle" sub="Deneme sonuç belgesini (PDF) seç. Okulizyon belgeleri otomatik okunur; diğerlerinde netleri elle girebilirsin." />

      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-line bg-paper px-6 py-10 text-center hover:border-iris">
        <FileUp size={30} className="text-iris" />
        <span className="font-bold">{file ? file.name : "PDF dosyası seç"}</span>
        <span className="text-sm text-mist">En fazla 10 MB</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
      </label>

      <div className="mt-4 space-y-3">
        {busy && !file && <Notice>Dosya inceleniyor…</Notice>}
        <ErrorNote>{error}</ErrorNote>
        {dup && <Notice tone="warn">Bu PDF daha önce yüklenmiş: <Link className="underline" href={`${base}deneme/?id=${dup.id}`}>{dup.title}</Link>.</Notice>}
        {parseError && file && <Notice tone="warn">Bu belgeyi otomatik okuyamadık. {parseError} PDF yine kaydedilir; istersen netleri aşağıya elle gir.</Notice>}
        {parsed && (
          <Notice tone="ok">
            Belge okundu: altı dersin sonuçları{parsed.outcomes.length ? " ve kazanım tablosu" : ""} alındı.
            {parsed.studentName ? ` Belgedeki öğrenci adı: ${parsed.studentName}. Doğru kişiye ait olduğundan emin ol.` : ""}
          </Notice>
        )}
        {parsed?.warnings.filter((w) => w.severity === "warning").map((w, i) => <Notice key={i} tone="warn">{w.message}</Notice>)}
      </div>

      {file && (
        <div className="mt-8 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Deneme adı"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Yayınevi"><input className="field" value={publisher} onChange={(e) => setPublisher(e.target.value)} /></Field>
            <Field label="Tarih" hint="Belgede tarih yoksa denemenin yapıldığı günü seç."><input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Deneme puanı" hint="İsteğe bağlı; hedef yolculuğu bu puanla hesaplanır."><input className="field" inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} /></Field>
          </div>

          {parsed && mode === "parsed" ? (
            <div className="panel divide-y divide-line">
              {parsed.subjects.map((s) => {
                const sub = subjects.find((x) => x.code === s.code)!;
                return (
                  <div key={s.code} className="flex items-center gap-3 px-4 py-2.5">
                    <SubjectDot color={sub.color} /><span className="flex-1 font-bold">{sub.label}</span>
                    <span className="num text-mist">{s.correct} D, {s.wrong} Y, {s.blank} B</span>
                    <span className="num w-14 text-right font-semibold">{s.net.toLocaleString("tr-TR")}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <fieldset>
              <legend className="label">Sonuçlar</legend>
              <div className="mb-3 flex gap-2">
                <button type="button" onClick={() => setMode("manual")} className={`btn btn-sm ${mode === "manual" ? "btn-primary" : "btn-quiet"}`}>Netleri elle gir</button>
                <button type="button" onClick={() => setMode("pdf_only")} className={`btn btn-sm ${mode === "pdf_only" ? "btn-primary" : "btn-quiet"}`}>Yalnızca PDF</button>
              </div>
              {mode === "manual" && (
                <div className="panel divide-y divide-line">
                  {subjects.map((s) => (
                    <div key={s.code} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-3 px-4 py-2">
                      <span className="flex items-center gap-2 font-bold"><SubjectDot color={s.color} />{s.label} <span className="font-normal text-mist">/{s.lgs_questions}</span></span>
                      {(["correct", "wrong"] as const).map((k) => (
                        <input key={k} className="field text-center" inputMode="numeric" aria-label={`${s.label} ${k === "correct" ? "doğru" : "yanlış"}`}
                          placeholder={k === "correct" ? "Doğru" : "Yanlış"} value={rows[s.code]?.[k] ?? ""}
                          onChange={(e) => setRows({ ...rows, [s.code]: { correct: rows[s.code]?.correct ?? "", wrong: rows[s.code]?.wrong ?? "", [k]: e.target.value.replace(/\D/g, "") } })} />
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {mode === "manual" && <p className="hint">Boş ve net otomatik hesaplanır (3 yanlış 1 doğruyu götürür).</p>}
            </fieldset>
          )}
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Kaydediliyor…" : "Denemeyi kaydet"}</button>
        </div>
      )}
    </div>
  );
}
