"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loading } from "@/components/ui";
import { Brand } from "@/components/shells";
import { isConfigured } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";

export default function Home() {
  const { loading, profile } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!isConfigured || loading) return;
    router.replace(profile ? homeFor(profile.role) : "/giris/");
  }, [loading, profile, router]);

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <Brand />
        <h1 className="mt-8 text-3xl font-semibold">Kurulum tamamlanmamış</h1>
        <p className="mt-3 text-mist">
          Bu sürüm bir Supabase projesine bağlı değil. Derlemeden önce <code>NEXT_PUBLIC_SUPABASE_URL</code> ve{" "}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> değerlerini ayarlayın. Adımlar README dosyasında.
        </p>
      </main>
    );
  }
  return <main className="p-6"><Loading /></main>;
}
