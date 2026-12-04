"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isConfigured, sb } from "./supabase";
import type { Profile, Role } from "./types";

type SessionState = {
  loading: boolean;
  profile: Profile | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isConfigured);
  const [profile, setProfile] = useState<Profile | null>(null);

  const refresh = useCallback(async () => {
    if (!isConfigured) return;
    const { data } = await sb().auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) {
      setProfile(null);
      setLoading(false);
      return;
    }
    const { data: p } = await sb().from("profiles").select("*").eq("id", uid).maybeSingle();
    setProfile((p as Profile | null) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- oturum dış kaynaktan (Supabase) eşitlenir
    void refresh();
    const { data } = sb().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await sb().auth.signOut();
    setProfile(null);
  }, []);

  return <Ctx.Provider value={{ loading, profile, refresh, signOut }}>{children}</Ctx.Provider>;
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider eksik");
  return v;
}

/** Profil gerektiren sayfalar için: oturum yoksa girişe, rol uymuyorsa kendi ana sayfasına yönlendirir */
export function useRequireProfile(roles?: Role[]): Profile | null {
  const { loading, profile } = useSession();
  const router = useRouter();
  const ok = !!profile && profile.is_active && (!roles || roles.includes(profile.role));
  useEffect(() => {
    if (loading) return;
    if (!profile || !profile.is_active) router.replace("/giris/");
    else if (profile.must_change_password) router.replace("/sifre/");
    else if (!profile.privacy_ack_at) router.replace("/aydinlatma/");
    else if (roles && !roles.includes(profile.role)) router.replace(homeFor(profile.role));
  }, [loading, profile, roles, router]);
  return ok && !profile!.must_change_password && profile!.privacy_ack_at ? profile : null;
}

export const homeFor = (r: Role) => (r === "student" ? "/ogrenci/" : "/panel/");
