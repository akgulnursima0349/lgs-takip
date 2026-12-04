"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Flag, LogOut } from "lucide-react";
import { useBase } from "@/components/base";
import { ErrorNote, Notice, PageTitle, Section, Toggle } from "@/components/ui";
import { loadReflections, saveReflection, updateStudentPrefs } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { addDays, formatDate, isoWeekday, todayIstanbul, weekStart } from "@/modules/planning/dates";
import { PasswordChange } from "@/components/password-change";

export default function MePage() {
  const { profile, signOut } = useSession();
  const { settings, reloadBase } = useBase();
  const [error, setError] = useState<string | null>(null);

  async function prefs(countdown: boolean, quote: boolean) {
    try {
      await updateStudentPrefs(countdown, quote);
      await reloadBase();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div>
      <PageTitle title={profile!.display_name} sub={`Kullanıcı adın: ${profile!.username}`} />
      <Link href="/ogrenci/hedef/" className="panel mb-8 flex items-center gap-4 px-5 py-4 hover:border-iris">
        <span className="grid size-11 place-items-center rounded-full bg-sun text-ink"><Flag size={20} /></span>
        <span className="flex-1"><span className="block font-bold">Hedef liselerim ve yolculuğum</span><span className="text-sm text-mist">Ana hedefini ve yakın hedeflerini düzenle</span></span>
        <ChevronRight className="text-mist" />
      </Link>

      <Reflection />

      <Section title="Ana sayfam">
        <div className="panel divide-y divide-line px-5">
          <Toggle checked={settings.show_countdown} onChange={(v) => void prefs(v, settings.show_quote)} label="Sınav sayacını göster" hint="Kalan gün sayısı seni geriyorsa gizleyebilirsin." />
          <Toggle checked={settings.show_quote} onChange={(v) => void prefs(settings.show_countdown, v)} label="Günün sözünü göster" />
        </div>
        <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
      </Section>

      <Section title="Şifre"><PasswordChange /></Section>
      <button type="button" className="btn btn-quiet" onClick={() => void signOut()}><LogOut size={18} />Çıkış yap</button>
    </div>
  );
}

function Reflection() {
  const today = todayIstanbul();
  const week = isoWeekday(today) === 1 ? addDays(weekStart(today), -7) : weekStart(today);
  const q = useLoad(loadReflections, []);
  const current = q.data?.find((r) => r.week_start === week);
  const [best, setBest] = useState("");
  const [change, setChange] = useState("");
  const [shared, setShared] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!current) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- form kayıtlı yanıtla doldurulur
    setBest(current.best_thing ?? ""); setChange(current.change_next ?? ""); setShared(current.shared_with_parents);
  }, [current]);

  async function save() {
    setError(null);
    try {
      await saveReflection(week, best, change, shared);
      setMsg("Kaydedildi.");
      void q.reload();
    } catch (e) {
      setError(errorText(e));
    }
  }
  const dow = isoWeekday(today);
  return (
    <Section title="Haftanın notu" aside={<span className="text-sm text-mist">{formatDate(week)} haftası</span>}>
      <div className="panel space-y-4 px-5 py-5">
        {(dow === 7 || dow === 1) && !current && <Notice>Haftayı kapatırken iki kısa soru. İstersen yanıtla, istemezsen geç.</Notice>}
        <label className="block"><span className="label">Bu hafta en iyi giden ne oldu?</span>
          <textarea className="field min-h-20" value={best} onChange={(e) => setBest(e.target.value)} maxLength={500} /></label>
        <label className="block"><span className="label">Gelecek hafta neyi farklı yapmak istersin?</span>
          <textarea className="field min-h-20" value={change} onChange={(e) => setChange(e.target.value)} maxLength={500} /></label>
        <Toggle checked={shared} onChange={setShared} label="Ailemle paylaş" hint="Kapalıyken bu notu yalnızca sen görürsün. Öğretmenler hiçbir zaman görmez." />
        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => void save()}>Notu kaydet</button>
          {msg && <span className="text-sm text-mint">{msg}</span>}
        </div>
      </div>
    </Section>
  );
}
