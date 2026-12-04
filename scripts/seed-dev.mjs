// YALNIZCA YEREL GELİŞTİRME: sentetik kullanıcılar ve örnek veri (`npx supabase start` sonrası).
// Bütün isimler ve değerler uydurmadır. Şifre: Gelistirme-2026
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.SUPABASE_ANON_KEY;
if (!key || !anon || !/127\.0\.0\.1|localhost/.test(url)) {
  console.error("Yalnızca yerel Supabase'e karşı çalışır: SUPABASE_SERVICE_ROLE_KEY ve SUPABASE_ANON_KEY gerekli.");
  process.exit(1);
}
const PASSWORD = "Gelistirme-2026";
const admin = createClient(url, key, { auth: { persistSession: false } });

const users = [
  { username: "elif", display_name: "Elif", role: "student" },
  { username: "anne", display_name: "Ayşe Hanım", role: "parent", is_admin: true },
  { username: "baba", display_name: "Mehmet Bey", role: "parent" },
  { username: "mat.hoca", display_name: "Kerem Hoca", role: "teacher", subjects: ["matematik"] },
  { username: "fen.hoca", display_name: "Zeynep Hoca", role: "teacher", subjects: ["fen"] },
  { username: "turkce.hoca", display_name: "Selin Hoca", role: "teacher", subjects: ["turkce"] },
];

const ids = {};
for (const u of users) {
  const c = await admin.auth.admin.createUser({ email: `${u.username}@lgs-aile.example.com`, password: PASSWORD, email_confirm: true });
  if (c.error) { console.error(u.username, c.error.message); process.exit(1); }
  ids[u.username] = c.data.user.id;
  const p = await admin.from("profiles").insert({
    id: c.data.user.id, role: u.role, display_name: u.display_name, username: u.username,
    is_admin: !!u.is_admin, must_change_password: false, privacy_ack_at: new Date().toISOString(),
  });
  if (p.error) { console.error(p.error.message); process.exit(1); }
  for (const s of u.subjects ?? []) await admin.from("teacher_subjects").insert({ teacher_id: c.data.user.id, subject_code: s });
}

async function as(username) {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const r = await c.auth.signInWithPassword({ email: `${username}@lgs-aile.example.com`, password: PASSWORD });
  if (r.error) throw r.error;
  return c;
}
const ok = (r) => { if (r.error) { console.error(r.error.message); process.exit(1); } return r.data; };

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
const add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dow = (d) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return w === 0 ? 7 : w; };
// Bugünden itibaren dinlenme günü (Pazar) olmayan günler
const days = []; for (let i = 0; days.length < 8; i++) { const d = add(today, i); if (dow(d) !== 7) days.push(d); }

const mat = await as("mat.hoca");
ok(await mat.rpc("save_assignment", { p: { subject_code: "matematik", title: "Üslü ifadeler tekrar testi", source: "Kırmızı kitap s. 40–52",
  question_count: 60, due_date: days[4], priority: "high", description: "Her gün önce konu özetine 5 dk göz at.",
  tasks: [{ planned_date: days[0], question_count: 20, estimated_minutes: 45 }, { planned_date: days[1], question_count: 20, estimated_minutes: 45 }, { planned_date: days[2], question_count: 20, estimated_minutes: 45 }] } }));
const fen = await as("fen.hoca");
ok(await fen.rpc("save_assignment", { p: { subject_code: "fen", title: "DNA ve genetik kod", source: "Fen soru bankası 3. ünite",
  question_count: 30, due_date: days[5], priority: "normal",
  tasks: [{ planned_date: days[0], question_count: 15, estimated_minutes: 30 }, { planned_date: days[3], question_count: 15, estimated_minutes: 30 }] } }));
const tr = await as("turkce.hoca");
ok(await tr.rpc("save_assignment", { p: { subject_code: "turkce", title: "Paragraf: ana düşünce", question_count: 25, due_date: days[3], priority: "normal",
  tasks: [{ planned_date: days[1], question_count: 25, estimated_minutes: 35 }] } }));

const elif = await as("elif");
ok(await elif.rpc("save_target_school", { p_id: null, p_name: "Sivas Fen Lisesi", p_is_primary: true, p_base_score: 468.5, p_percentile: 1.9, p_note: "" }));
ok(await elif.rpc("save_target_school", { p_id: null, p_name: "Sivas Anadolu Lisesi", p_is_primary: false, p_base_score: 441.2, p_percentile: 5.1, p_note: "" }));

// Sentetik denemeler: PDF olarak test dosyası yüklenir, sonuçlar elle girilir
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const anne = await as("anne");
const exams = [
  { title: "Kasım Kurumsal Deneme", date: add(today, -40), score: 402.4, r: [[14, 3], [12, 4], [13, 3], [8, 1], [9, 1], [8, 1]] },
  { title: "Okul Ortak Deneme 2", date: add(today, -26), score: 418.9, r: [[15, 2], [13, 3], [14, 3], [8, 1], [9, 0], [9, 1]] },
  { title: "LGS Prova 3", date: add(today, -12), score: 427.1, r: [[16, 2], [14, 3], [15, 2], [9, 1], [9, 1], [9, 0]] },
];
const codes = ["turkce", "matematik", "fen", "inkilap", "din", "ingilizce"];
for (const [i, e] of exams.entries()) {
  const bytes = Buffer.concat([readFileSync("tests/fixtures/okulizyon/sentetik-a.pdf"), Buffer.from(`\n%seed-${i}\n%%EOF\n`)]);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const path = `exams/${sha}.pdf`;
  ok(await anne.storage.from("exam-pdfs").upload(path, bytes, { contentType: "application/pdf" }));
  ok(await anne.rpc("create_exam", { p: { title: e.title, publisher: "Sentetik Yayınları", exam_date: e.date, pdf_path: path, pdf_sha256: sha,
    entry_mode: "manual", score: e.score, subjects: codes.map((c, j) => ({ code: c, correct: e.r[j][0], wrong: e.r[j][1] })) } }));
}
ok(await anne.rpc("send_kudos", { p_message: "Bu hafta matematikte çok emek verdin, seninle gurur duyuyoruz." }));
console.log("Geliştirme verisi hazır. Kullanıcılar: elif, anne, baba, mat.hoca, fen.hoca, turkce.hoca · şifre: " + PASSWORD);
