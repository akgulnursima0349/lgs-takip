"use client";

import { useState } from "react";
import { errorText, sb } from "@/lib/supabase";
import { ErrorNote } from "./ui";

export function PasswordChange() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  async function save() {
    setError(null); setOk(false);
    if (pw.length < 8) return setError("Şifre en az 8 karakter olmalı.");
    if (pw !== pw2) return setError("İki şifre aynı değil.");
    const r = await sb().auth.updateUser({ password: pw });
    if (r.error) return setError(/same/i.test(r.error.message) ? "Yeni şifre eskisinden farklı olmalı." : errorText(r.error));
    setPw(""); setPw2(""); setOk(true);
  }
  return (
    <div className="panel grid gap-3 px-5 py-5 sm:grid-cols-2">
      <label className="block"><span className="label">Yeni şifre</span><input className="field" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label className="block"><span className="label">Yeni şifre (tekrar)</span><input className="field" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote>{ok && <p className="text-sm text-mint">Şifren değiştirildi.</p>}</div>
      <div><button type="button" className="btn btn-quiet" onClick={() => void save()}>Şifremi değiştir</button></div>
    </div>
  );
}
