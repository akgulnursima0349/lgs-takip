"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useBase } from "@/components/base";
import { ExamDetail } from "@/components/exams";
import { Loading } from "@/components/ui";
import { useSession } from "@/lib/session";

function Inner() {
  const id = useSearchParams().get("id") ?? "";
  const { profile } = useSession();
  const { settings } = useBase();
  return <ExamDetail id={id} base="/ogrenci/" viewer={profile!} showRankings={settings.show_rankings_to_student} />;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
