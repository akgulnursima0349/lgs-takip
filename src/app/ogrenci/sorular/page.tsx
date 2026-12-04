"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loading } from "@/components/ui";
import { WqOverview } from "@/components/wq";
import { useSession } from "@/lib/session";

function Inner() {
  const exam = useSearchParams().get("deneme");
  const { profile } = useSession();
  return <WqOverview base="/ogrenci/" viewer={profile!} examFilter={exam} />;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
