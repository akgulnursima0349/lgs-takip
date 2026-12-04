"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/shells";
import { ErrorNote, Loading } from "@/components/ui";
import { ackPrivacy } from "@/lib/data";
import { errorText } from "@/lib/supabase";
import { homeFor, useSession } from "@/lib/session";

export default function PrivacyPage() {
  const { loading, profile, refresh } = useSession();
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!loading && !profile) router.replace("/giris/");
  }, [loading, profile, router]);
  if (!profile) return <main className="p-6"><Loading /></main>;

  async function accept() {
    try {
      await ackPrivacy();
      await refresh();
      router.replace(homeFor(profile!.role));
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <Brand />
      <h1 className="mt-10 text-[2rem] font-semibold">Verilerin nasıl tutuluyor?</h1>
      <div className="mt-5 space-y-4 text-[1.0625rem] leading-relaxed">
        <p>Bu platform tek bir öğrencinin LGS hazırlığı için ailesi ve özel ders öğretmenleri arasında kullanılır. Kayıt sayfası yoktur; hesapları yalnızca yönetici veli açar.</p>
        <p>Tutulan bilgiler: kullanıcıların adı ve kullanıcı adı, deneme sonuç belgeleri (PDF) ve sonuçları, ödevler ve görevlerin durumu, hedef liseler, tebrik notları ve öğrencinin isteğe bağlı haftalık notları. Okul adı, öğrenci numarası, kimlik numarası, adres veya telefon tutulmaz.</p>
        <p>Veriler Supabase altyapısında, Avrupa Birliği&apos;nde (Frankfurt) bulunan sunucularda saklanır; yani yurt dışında barındırılır. Deneme PDF&apos;leri herkese açık bir bağlantıyla paylaşılmaz; yalnızca giriş yapmış kişiler birkaç dakika geçerli bir bağlantıyla açabilir.</p>
        <p>Öğrencinin haftalık notlarını öğretmenler hiç göremez; veliler yalnızca öğrenci paylaşmayı seçerse görür. Bir kişinin verilerinin silinmesini yönetici veliden isteyebilirsin.</p>
      </div>
      <label className="mt-8 flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 accent-iris" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>Okudum; verilerin bu şekilde işlenmesini kabul ediyorum.</span>
      </label>
      <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>
      <button type="button" className="btn btn-primary mt-6" disabled={!checked} onClick={() => void accept()}>Devam et</button>
    </main>
  );
}
