"use client";

import { useState } from "react";
import { Copy, LogOut, Plus } from "lucide-react";
import { useBase } from "@/components/base";
import { PasswordChange } from "@/components/password-change";
import { ErrorNote, Field, Loading, Notice, PageTitle, Section, Sheet, Toggle } from "@/components/ui";
import { accountAction, loadQuotes, saveCapacity, saveQuote, updateMasterySettings, updateSettings } from "@/lib/data";
import { errorText, USERNAME_RE } from "@/lib/supabase";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import type { CapacityRow, Profile, Quote, Role } from "@/lib/types";
import { weekdayName } from "@/modules/planning/dates";
import { CAPACITY_BUFFER } from "@/modules/planning/load";

const ROLE_TR: Record<Role, string> = { student: "Öğrenci", parent: "Veli", teacher: "Öğretmen" };

function tempPassword() {
  const A = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(r, (x) => A[x % A.length]).join("");
}

export default function SettingsPage() {
  const { profile, signOut } = useSession();
  const admin = profile!.is_admin;
  return (
    <div className="max-w-3xl">
      <PageTitle title={admin ? "Ayarlar" : "Hesabım"} sub={`${profile!.display_name}, kullanıcı adı: ${profile!.username}`} />
      {admin && <>
        <People />
        <Capacity />
        <General />
        <Quotes />
      </>}
      <Section title="Şifre"><PasswordChange /></Section>
      <button type="button" className="btn btn-quiet" onClick={() => void signOut()}><LogOut size={18} />Çıkış yap</button>
    </div>
  );
}

// ── Kişiler ──
function People() {
  const { profiles, teacherSubjects, subject, reloadBase } = useBase();
  const { profile: me } = useSession();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [secret, setSecret] = useState<{ username: string; password: string } | null>(null);
  const order: Role[] = ["student", "parent", "teacher"];
  const sorted = [...profiles].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.display_name.localeCompare(b.display_name, "tr"));

  return (
    <Section title="Kişiler" aside={<button type="button" className="btn btn-quiet btn-sm" onClick={() => setAdding(true)}><Plus size={16} />Kişi ekle</button>}>
      {secret && <SecretCard {...secret} onClose={() => setSecret(null)} />}
      <ul className="panel divide-y divide-line">
        {sorted.map((p) => (
          <li key={p.id}>
            <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sky" onClick={() => setEditing(p)}>
              <span className="flex-1">
                <span className={`block font-bold ${p.is_active ? "" : "text-mist line-through"}`}>{p.display_name}{p.id === me!.id ? " (siz)" : ""}</span>
                <span className="block text-sm text-mist">
                  {ROLE_TR[p.role]}{p.is_admin ? ", yönetici" : ""}
                  {p.role === "teacher" ? `: ${teacherSubjects.filter((t) => t.teacher_id === p.id).map((t) => subject(t.subject_code).label).join(", ")}` : ""}
                  {!p.is_active ? ", pasif" : ""}
                </span>
              </span>
              <span className="text-sm text-mist">{p.username}</span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Kişi ekle">
        <AddPerson onDone={(u, pw) => { setAdding(false); setSecret({ username: u, password: pw }); void reloadBase(); }} />
      </Sheet>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing?.display_name ?? ""}>
        {editing && <EditPerson person={editing} onDone={(pw) => { const u = editing.username; setEditing(null); if (pw) setSecret({ username: u, password: pw }); void reloadBase(); }} />}
      </Sheet>
    </Section>
  );
}

function SecretCard({ username, password, onClose }: { username: string; password: string; onClose: () => void }) {
  const text = `Kullanıcı adı: ${username}\nGeçici şifre: ${password}`;
  return (
    <div className="mb-4 rounded-2xl bg-sun-soft px-5 py-4">
      <p className="font-bold">Giriş bilgileri (yalnızca şimdi gösteriliyor)</p>
      <pre className="mt-2 font-sans text-[1.0625rem]">{text}</pre>
      <p className="hint">Kişiye iletin; ilk girişte kendi şifresini belirlemesi istenir.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => void navigator.clipboard.writeText(text)}><Copy size={16} />Kopyala</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Kapat</button>
      </div>
    </div>
  );
}

function SubjectPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { subjects } = useBase();
  return (
    <fieldset>
      <legend className="label">Dersleri</legend>
      <div className="flex flex-wrap gap-2">
        {subjects.map((s) => {
          const on = value.includes(s.code);
          return (
            <button key={s.code} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== s.code) : [...value, s.code])}
              className={`rounded-full px-3 py-1.5 text-sm font-bold ${on ? "bg-ink text-white" : "bg-paper text-mist ring-1 ring-line"}`}>{s.label}</button>
          );
        })}
      </div>
    </fieldset>
  );
}

function AddPerson({ onDone }: { onDone: (username: string, password: string) => void }) {
  const { profiles } = useBase();
  const hasStudent = profiles.some((p) => p.role === "student");
  const [role, setRole] = useState<Role>(hasStudent ? "teacher" : "student");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    const u = username.trim().toLocaleLowerCase("tr-TR");
    if (!USERNAME_RE.test(u)) return setError("Kullanıcı adı 3–30 karakter olmalı; yalnızca küçük harf (Türkçe karakter olmadan), rakam, nokta, tire veya alt çizgi.");
    if (role === "teacher" && subjects.length === 0) return setError("Öğretmenin en az bir dersini seçin.");
    const password = tempPassword();
    setBusy(true);
    try {
      await accountAction({ action: "create_user", role, display_name: name, username: u, password, is_admin: isAdmin, subjects });
      onDone(u, password);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="label">Rol</legend>
        <div className="flex gap-2">
          {(["student", "parent", "teacher"] as Role[]).filter((r) => r !== "student" || !hasStudent).map((r) => (
            <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)}
              className={`btn btn-sm ${role === r ? "btn-primary" : "btn-quiet"}`}>{ROLE_TR[r]}</button>
          ))}
        </div>
      </fieldset>
      <Field label="Ad" hint={role === "student" ? "Öğrenci ana sayfasında bu adla selamlanır." : undefined}><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Kullanıcı adı" hint="Ör. elif, mat.hoca"><input className="field" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
      {role === "teacher" && <SubjectPicker value={subjects} onChange={setSubjects} />}
      {role === "parent" && <Toggle checked={isAdmin} onChange={setIsAdmin} label="Yönetici" hint="Kişi ekleyebilir, kapasite ve ayarları değiştirebilir." />}
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Hesap açılıyor…" : "Hesabı aç"}</button>
    </div>
  );
}

function EditPerson({ person, onDone }: { person: Profile; onDone: (newPassword?: string) => void }) {
  const { teacherSubjects } = useBase();
  const { profile: me } = useSession();
  const [name, setName] = useState(person.display_name);
  const [isAdmin, setIsAdmin] = useState(person.is_admin);
  const [subjects, setSubjects] = useState(teacherSubjects.filter((t) => t.teacher_id === person.id).map((t) => t.subject_code));
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, pw?: string) => {
    setError(null);
    try { await fn(); onDone(pw); } catch (e) { setError(errorText(e)); }
  };
  const self = person.id === me!.id;
  return (
    <div className="space-y-4">
      <p className="text-sm text-mist">{ROLE_TR[person.role]}, kullanıcı adı: {person.username}</p>
      <Field label="Ad"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      {person.role === "teacher" && <SubjectPicker value={subjects} onChange={setSubjects} />}
      {person.role === "parent" && <Toggle checked={isAdmin} onChange={setIsAdmin} label="Yönetici" />}
      <ErrorNote>{error}</ErrorNote>
      <button type="button" className="btn btn-primary" onClick={() => void run(() => accountAction({ action: "update_user", user_id: person.id, display_name: name, is_admin: isAdmin, subjects }))}>Kaydet</button>
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => {
          const pw = tempPassword();
          void run(() => accountAction({ action: "reset_password", user_id: person.id, password: pw }), pw);
        }}>Şifresini yenile</button>
        {!self && (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => void run(() => accountAction({ action: "set_active", user_id: person.id, active: !person.is_active }))}>
            {person.is_active ? "Pasife al" : "Yeniden etkinleştir"}
          </button>
        )}
      </div>
      {person.is_active && !self && <p className="hint">Pasife alınan kişi giriş yapamaz; verdiği ödevler ve yüklediği denemeler kalır.</p>}
    </div>
  );
}

// ── Kapasite ──
function Capacity() {
  const { capacity, reloadBase } = useBase();
  const [rows, setRows] = useState<CapacityRow[]>(capacity.map((c) => ({ ...c })));
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const set = (w: number, patch: Partial<CapacityRow>) => { setOk(false); setRows(rows.map((r) => (r.weekday === w ? { ...r, ...patch } : r))); };
  async function save() {
    setError(null);
    try { await saveCapacity(rows); await reloadBase(); setOk(true); } catch (e) { setError(errorText(e)); }
  }
  return (
    <Section title="Günlük çalışma kapasitesi">
      <p className="mb-3 text-sm text-mist">
        Okul ve özel ders saatleri dışında, öğrencinin ödevlere ayırabileceği süre. Planlamada bu sürenin %{Math.round(CAPACITY_BUFFER * 100)}&apos;i dolu sayılır; kalan pay nefes almak içindir.
        Haftada en az bir dinlenme günü olmalı.
      </p>
      <ul className="panel divide-y divide-line">
        {rows.map((r) => (
          <li key={r.weekday} className="grid grid-cols-[1fr_6rem_auto] items-center gap-3 px-4 py-2">
            <span className="font-bold">{weekdayName(r.weekday)}</span>
            <input className="field text-center" inputMode="numeric" aria-label={`${weekdayName(r.weekday)} dakika`} disabled={r.is_rest_day}
              value={r.is_rest_day ? "" : r.minutes} placeholder="–" onChange={(e) => set(r.weekday, { minutes: Math.min(600, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-mint" checked={r.is_rest_day} onChange={(e) => set(r.weekday, { is_rest_day: e.target.checked, minutes: e.target.checked ? 0 : r.minutes || 60 })} />
              Dinlenme
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2"><ErrorNote>{error}</ErrorNote>{ok && <Notice tone="ok">Kapasite kaydedildi.</Notice>}</div>
      <button type="button" className="btn btn-primary mt-3" onClick={() => void save()}>Kapasiteyi kaydet</button>
    </Section>
  );
}

// ── Genel ayarlar ──
function General() {
  const { settings, reloadBase } = useBase();
  const [s, setS] = useState({ ...settings });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  async function save() {
    setError(null);
    try {
      await updateSettings(s);
      await updateMasterySettings(s.mastery_threshold, s.mastery_min_questions);
      await reloadBase(); setOk(true);
    } catch (e) { setError(errorText(e)); }
  }
  return (
    <Section title="Sınav ve görünüm">
      <div className="panel space-y-1 px-5 py-4">
        <div className="grid gap-4 pb-3 sm:grid-cols-2">
          <Field label="Sınav tarihi" hint="2027 LGS: 13 Haziran 2027"><input className="field" type="date" value={s.exam_date} onChange={(e) => { setOk(false); setS({ ...s, exam_date: e.target.value }); }} /></Field>
          <Field label="Eğitim yılı başlangıcı" hint="Sayaçtaki ilerleme çizgisi için."><input className="field" type="date" value={s.school_year_start} onChange={(e) => { setOk(false); setS({ ...s, school_year_start: e.target.value }); }} /></Field>
        </div>
        <Toggle checked={s.show_rankings_to_student} onChange={(v) => { setOk(false); setS({ ...s, show_rankings_to_student: v }); }}
          label="Öğrenci deneme puanını ve sıralamasını görsün" hint="Kapalıyken öğrenci netlerini görür; puan ve sıralama yalnızca yetişkinlere görünür." />
        <div className="grid gap-4 border-t border-line pt-3 sm:grid-cols-2">
          <Field label="Kazanım giderme eşiği (%)" hint="Kontrol testinde bu başarıya ulaşılmadan kazanım giderildi sayılmaz.">
            <input className="field" inputMode="numeric" value={s.mastery_threshold} onChange={(e) => { setOk(false); setS({ ...s, mastery_threshold: Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0) }); }} />
          </Field>
          <Field label="Kontrol testinde en az soru" hint="Tek bir sorunun doğru çözülmesi yeterli kanıt değildir.">
            <input className="field" inputMode="numeric" value={s.mastery_min_questions} onChange={(e) => { setOk(false); setS({ ...s, mastery_min_questions: Math.min(30, Number(e.target.value.replace(/\D/g, "")) || 0) }); }} />
          </Field>
        </div>
        <Toggle checked={s.capacity_mode === "block"} onChange={(v) => { setOk(false); setS({ ...s, capacity_mode: v ? "block" : "warn" }); }}
          label="Kapasite aşımında ödev kaydedilemesin" hint="Kapalıyken öğretmen uyarı görür ama kaydedebilir." />
      </div>
      <div className="mt-3 space-y-2"><ErrorNote>{error}</ErrorNote>{ok && <Notice tone="ok">Ayarlar kaydedildi.</Notice>}</div>
      <button type="button" className="btn btn-primary mt-3" onClick={() => void save()}>Ayarları kaydet</button>
    </Section>
  );
}

// ── Günün sözleri ──
function Quotes() {
  const q = useLoad(() => loadQuotes(true), []);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [calm, setCalm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggle(x: Quote) {
    try { await saveQuote({ id: x.id, text: x.text, author: x.author ?? "", tag: x.tag, is_active: !x.is_active }); void q.reload(); } catch (e) { setError(errorText(e)); }
  }
  async function add() {
    try { await saveQuote({ id: null, text, author: "", tag: calm ? "calm" : "general", is_active: true }); setText(""); void q.reload(); } catch (e) { setError(errorText(e)); }
  }
  const active = q.data?.filter((x) => x.is_active).length ?? 0;
  return (
    <Section title="Günün sözleri" aside={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>{open ? "Gizle" : `Listeyi aç (${active} etkin)`}</button>}>
      <p className="text-sm text-mist">Her gün biri gösterilir; liste bitmeden tekrar etmez. Sınava son bir haftada yalnızca “sakinleştirici” işaretli sözler çıkar.</p>
      {open && (!q.data ? <Loading /> : (
        <>
          <div className="panel mt-3 space-y-3 px-5 py-4">
            <Field label="Yeni söz" hint="Çabayı ve süreci öne çıkaran, kıyas ve korku içermeyen kısa bir cümle."><textarea className="field min-h-16" maxLength={240} value={text} onChange={(e) => setText(e.target.value)} /></Field>
            <Toggle checked={calm} onChange={setCalm} label="Sakinleştirici" />
            <button type="button" className="btn btn-primary btn-sm" disabled={!text.trim()} onClick={() => void add()}>Sözü ekle</button>
          </div>
          <ErrorNote>{error}</ErrorNote>
          <ul className="panel mt-3 divide-y divide-line">
            {q.data.map((x) => (
              <li key={x.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <span className={`flex-1 ${x.is_active ? "" : "text-mist line-through"}`}>{x.text}{x.tag === "calm" ? <span className="text-mint"> (sakinleştirici)</span> : ""}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggle(x)}>{x.is_active ? "Kaldır" : "Geri al"}</button>
              </li>
            ))}
          </ul>
        </>
      ))}
    </Section>
  );
}
