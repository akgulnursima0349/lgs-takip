import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

/** Tarayıcı istemcisi. Güvenlik tamamen veri tabanındaki RLS ve fonksiyon denetimlerine dayanır. */
export function sb(): SupabaseClient {
  if (!isConfigured) throw new Error("Supabase ayarları eksik (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY).");
  client ??= createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "lgs-aile-oturum" } });
  return client;
}

/** Kullanıcı adı, Supabase Auth'ta e-posta olarak saklanır. Bu adrese hiçbir zaman e-posta gönderilmez. */
export const LOGIN_DOMAIN = "lgs-aile.example.com";
export const usernameToEmail = (u: string) => `${u.trim().toLocaleLowerCase("tr-TR")}@${LOGIN_DOMAIN}`;
export const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;

/** Veri tabanı hata mesajını kullanıcıya gösterilebilir metne çevirir */
export function errorText(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(m)) return "Kullanıcı adı veya şifre hatalı.";
  if (/banned/i.test(m)) return "Bu hesap kullanıma kapalı. Yönetici veliyle görüş.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.";
  if (/JWT expired/i.test(m)) return "Oturum süresi doldu. Yeniden giriş yap.";
  if (/permission denied/i.test(m)) return "Bu işlem için yetkin yok.";
  return m;
}
