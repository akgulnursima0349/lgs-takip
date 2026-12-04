// Hesap işlemleri (yalnızca yönetici veli). service_role anahtarı yalnızca burada, sunucuda kullanılır.
// Eylemler: create_user, update_user, reset_password, set_active
// Dış bağımlılık yoktur: Supabase Auth ve REST uç noktaları doğrudan fetch ile çağrılır.

const LOGIN_DOMAIN = "lgs-aile.example.com";
const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;
const SUBJECTS = ["turkce", "matematik", "fen", "inkilap", "din", "ingilizce"];
const ROLES = ["student", "parent", "teacher"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function checkPassword(p: unknown): string {
  if (typeof p !== "string" || p.length < 8 || p.length > 72) throw new HttpError(400, "Şifre 8–72 karakter olmalı.");
  return p;
}

type Json = Record<string, unknown>;

/** service_role ile Supabase REST ve Auth yönetim uç noktaları */
function adminApi(url: string, service: string) {
  const headers = { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" };
  async function call(path: string, init: RequestInit = {}) {
    const r = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
    const text = await r.text();
    const body = text ? JSON.parse(text) : null;
    if (!r.ok) throw new HttpError(r.status >= 500 ? 500 : 400, body?.msg ?? body?.message ?? body?.error_description ?? "İşlem başarısız.");
    return body;
  }
  return {
    select: (table: string, query: string) => call(`/rest/v1/${table}?${query}`) as Promise<Json[]>,
    count: async (table: string, query: string) => {
      const r = await fetch(`${url}/rest/v1/${table}?${query}&select=id`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" } });
      return Number(r.headers.get("content-range")?.split("/")[1] ?? 0);
    },
    insert: (table: string, rows: Json | Json[]) => call(`/rest/v1/${table}`, { method: "POST", body: JSON.stringify(rows), headers: { Prefer: "return=minimal" } }),
    update: (table: string, query: string, patch: Json) => call(`/rest/v1/${table}?${query}`, { method: "PATCH", body: JSON.stringify(patch), headers: { Prefer: "return=minimal" } }),
    remove: (table: string, query: string) => call(`/rest/v1/${table}?${query}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    createUser: (body: Json) => call("/auth/v1/admin/users", { method: "POST", body: JSON.stringify(body) }) as Promise<{ id: string }>,
    updateUser: (id: string, body: Json) => call(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteUser: (id: string) => call(`/auth/v1/admin/users/${id}`, { method: "DELETE" }),
  };
}

const enc = encodeURIComponent;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Yalnızca POST." });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    // Çağıran kim? Kendi oturum anahtarıyla doğrulanır.
    const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: authHeader } });
    const user = who.ok ? ((await who.json()) as { id?: string }) : null;
    if (!user?.id) throw new HttpError(401, "Oturum geçersiz.");

    const admin = adminApi(url, service);
    const [me] = await admin.select("profiles", `id=eq.${enc(user.id)}&select=id,is_admin,is_active`);
    if (!me?.is_active || !me.is_admin) throw new HttpError(403, "Bu işlem yalnızca yönetici veli tarafından yapılabilir.");

    const body = await req.json().catch(() => ({}));
    const subjectsOf = (v: unknown): string[] => {
      const list = Array.isArray(v) ? v.map(String) : [];
      if (list.some((s) => !SUBJECTS.includes(s))) throw new HttpError(400, "Geçersiz ders.");
      return [...new Set(list)];
    };

    switch (body.action) {
      case "create_user": {
        const role = String(body.role);
        const username = String(body.username ?? "").trim().toLocaleLowerCase("tr-TR");
        const displayName = String(body.display_name ?? "").trim();
        if (!ROLES.includes(role)) throw new HttpError(400, "Geçersiz rol.");
        if (!USERNAME_RE.test(username)) throw new HttpError(400, "Kullanıcı adı 3–30 karakter; küçük harf, rakam, nokta, tire veya alt çizgi olmalı.");
        if (displayName.length < 1 || displayName.length > 60) throw new HttpError(400, "Ad 1–60 karakter olmalı.");
        const password = checkPassword(body.password);
        const subjects = role === "teacher" ? subjectsOf(body.subjects) : [];
        if (role === "teacher" && subjects.length === 0) throw new HttpError(400, "Öğretmen için en az bir ders seçin.");

        if ((await admin.select("profiles", `username=eq.${enc(username)}&select=id`)).length) throw new HttpError(409, "Bu kullanıcı adı kullanılıyor.");
        if (role === "student" && (await admin.select("profiles", "role=eq.student&select=id")).length) {
          throw new HttpError(409, "Platformda zaten bir öğrenci hesabı var.");
        }

        const created = await admin.createUser({ email: `${username}@${LOGIN_DOMAIN}`, password, email_confirm: true, user_metadata: { username } });
        const uid = created.id;
        try {
          await admin.insert("profiles", {
            id: uid, role, display_name: displayName, username,
            is_admin: role === "parent" && body.is_admin === true, must_change_password: true,
          });
          if (subjects.length) await admin.insert("teacher_subjects", subjects.map((s) => ({ teacher_id: uid, subject_code: s })));
        } catch (e) {
          await admin.deleteUser(uid); // yarım hesap kalmasın
          throw e;
        }
        return json(200, { id: uid });
      }

      case "update_user": {
        const uid = String(body.user_id);
        const [target] = await admin.select("profiles", `id=eq.${enc(uid)}&select=*`);
        if (!target) throw new HttpError(404, "Kullanıcı bulunamadı.");
        const displayName = String(body.display_name ?? target.display_name).trim();
        if (displayName.length < 1 || displayName.length > 60) throw new HttpError(400, "Ad 1–60 karakter olmalı.");
        const isAdmin = target.role === "parent" ? body.is_admin === true : false;
        if (target.is_admin && !isAdmin) {
          if ((await admin.count("profiles", "is_admin=eq.true&is_active=eq.true")) <= 1) throw new HttpError(400, "En az bir yönetici veli kalmalı.");
        }
        await admin.update("profiles", `id=eq.${enc(uid)}`, { display_name: displayName, is_admin: isAdmin });
        if (target.role === "teacher" && Array.isArray(body.subjects)) {
          const subjects = subjectsOf(body.subjects);
          if (subjects.length === 0) throw new HttpError(400, "Öğretmen için en az bir ders seçin.");
          await admin.remove("teacher_subjects", `teacher_id=eq.${enc(uid)}`);
          await admin.insert("teacher_subjects", subjects.map((s) => ({ teacher_id: uid, subject_code: s })));
        }
        return json(200, { ok: true });
      }

      case "reset_password": {
        const uid = String(body.user_id);
        const password = checkPassword(body.password);
        await admin.updateUser(uid, { password });
        await admin.update("profiles", `id=eq.${enc(uid)}`, { must_change_password: uid !== me.id });
        return json(200, { ok: true });
      }

      case "set_active": {
        const uid = String(body.user_id);
        const active = body.active === true;
        if (uid === me.id && !active) throw new HttpError(400, "Kendi hesabınızı pasife alamazsınız.");
        const [target] = await admin.select("profiles", `id=eq.${enc(uid)}&select=is_admin`);
        if (!target) throw new HttpError(404, "Kullanıcı bulunamadı.");
        if (target.is_admin && !active && (await admin.count("profiles", "is_admin=eq.true&is_active=eq.true")) <= 1) {
          throw new HttpError(400, "En az bir yönetici veli kalmalı.");
        }
        await admin.updateUser(uid, { ban_duration: active ? "none" : "876000h" });
        await admin.update("profiles", `id=eq.${enc(uid)}`, { is_active: active });
        return json(200, { ok: true });
      }

      default:
        throw new HttpError(400, "Bilinmeyen işlem.");
    }
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "Beklenmeyen bir hata oluştu." });
  }
});
