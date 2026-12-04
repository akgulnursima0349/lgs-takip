"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ExamDetail } from "@/components/exams";
import { Loading } from "@/components/ui";
import { useSession } from "@/lib/session";

function Inner() {
  const id = useSearchParams().get("id") ?? "";
  const { profile } = useSession();
  return <ExamDetail id={id} base="/panel/" viewer={profile!} showRankings />;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
