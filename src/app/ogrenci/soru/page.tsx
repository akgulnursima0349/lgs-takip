"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loading } from "@/components/ui";
import { WqDetail } from "@/components/wq";
import { useSession } from "@/lib/session";

function Inner() {
  const id = useSearchParams().get("id") ?? "";
  const { profile } = useSession();
  return <WqDetail id={id} base="/ogrenci/" viewer={profile!} />;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
