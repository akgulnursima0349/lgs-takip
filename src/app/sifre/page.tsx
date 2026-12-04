"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/shells";
import { ErrorNote, Loading } from "@/components/ui";
import { markPasswordChanged } from "@/lib/data";
import { errorText, sb } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";

export default function ChangePasswordPage() {
  const { loading, profile, refresh } = useSession();
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !profile) router.replace("/giris/");
  }, [loading, profile, router]);
  if (!profile) return <main className="p-6"><Loading /></main>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 8) return setError("Şifre en az 8 karakter olmalı.");
    if (pw !== pw2) return setError("İki şifre aynı değil.");
    setBusy(true);
    try {
      const r = await sb().auth.updateUser({ password: pw });
      if (r.error) throw r.error;
      await markPasswordChanged();
      await refresh();
      router.replace(profile!.privacy_ack_at ? homeFor(profile!.role) : "/aydinlatma/");
    } catch (err) {
      setError(/same/i.test(String((err as Error).message)) ? "Yeni şifre eskisinden farklı olmalı." : errorText(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="w-full max-w-sm">
        <Brand />
        <h1 className="mt-10 text-[2rem] font-semibold">Kendi şifreni belirle</h1>
        <p className="mt-1 text-mist">Sana verilen geçici şifre yerine yalnızca senin bildiğin bir şifre seç.</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block">
            <span className="label">Yeni şifre</span>
            <input className="field" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
            <span className="hint block">En az 8 karakter.</span>
          </label>
          <label className="block">
            <span className="label">Yeni şifre (tekrar)</span>
            <input className="field" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Kaydediliyor…" : "Şifremi kaydet"}</button>
        </form>
      </div>
    </main>
  );
}
