// İlk yönetici veli hesabını açar. Yalnızca kurulumda, kendi bilgisayarınızda bir kez çalıştırılır.
// Kullanım (PowerShell):
//   $env:SUPABASE_URL="https://xxxx.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="..."
//   node scripts/ilk-yonetici.mjs kullanici.adi "Ad Soyad"
// Geçici şifre ekrana bir kez yazılır; ilk girişte değiştirilmesi istenir.
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";

const [username, ...nameParts] = process.argv.slice(2);
const displayName = nameParts.join(" ").trim();
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY ortam değişkenlerini ayarlayın.");
  process.exit(1);
}
if (!username || !/^[a-z0-9._-]{3,30}$/.test(username) || !displayName) {
  console.error('Kullanım: node scripts/ilk-yonetici.mjs kullanici.adi "Ad Soyad"');
  process.exit(1);
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const password = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const admin = createClient(url, key, { auth: { persistSession: false } });
const created = await admin.auth.admin.createUser({
  email: `${username}@lgs-aile.example.com`, password, email_confirm: true, user_metadata: { username },
});
if (created.error) {
  console.error("Hesap açılamadı:", created.error.message);
  process.exit(1);
}
const p = await admin.from("profiles").insert({
  id: created.data.user.id, role: "parent", display_name: displayName, username, is_admin: true, must_change_password: true,
});
if (p.error) {
  await admin.auth.admin.deleteUser(created.data.user.id);
  console.error("Profil oluşturulamadı:", p.error.message);
  process.exit(1);
}
console.log(`Yönetici veli hesabı açıldı.\n  Kullanıcı adı: ${username}\n  Geçici şifre:  ${password}\nİlk girişte yeni şifre belirlemeniz istenecek.`);
