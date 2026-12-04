"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/shells";
import { ErrorNote } from "@/components/ui";
import { errorText, sb, usernameToEmail } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";
import type { Profile } from "@/lib/types";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { refresh } = useSession();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await sb().auth.signInWithPassword({ email: usernameToEmail(username), password });
      if (r.error) throw r.error;
      const { data: p } = await sb().from("profiles").select("*").eq("id", r.data.user.id).maybeSingle();
      const profile = p as Profile | null;
      if (!profile || !profile.is_active) {
        await sb().auth.signOut();
        throw new Error("Bu hesap kullanıma kapalı. Yönetici veliyle görüş.");
      }
      await refresh();
      router.replace(profile.must_change_password ? "/sifre/" : !profile.privacy_ack_at ? "/aydinlatma/" : homeFor(profile.role));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="w-full max-w-sm">
        <Brand />
        <h1 className="mt-10 text-[2rem] font-semibold">Hoş geldin</h1>
        <p className="mt-1 text-mist">Kullanıcı adın ve şifrenle giriş yap.</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block">
            <span className="label">Kullanıcı adı</span>
            <input className="field" autoComplete="username" autoCapitalize="none" spellCheck={false} required
              value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Şifre</span>
            <input className="field" type="password" autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button>
        </form>
        <p className="hint mt-6">Şifreni unuttuysan yönetici veliden yenilemesini iste.</p>
      </div>
    </main>
  );
}
