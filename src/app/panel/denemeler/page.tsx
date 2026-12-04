"use client";

import { ExamsOverview } from "@/components/exams";
import { useSession } from "@/lib/session";

export default function Page() {
  const { profile } = useSession();
  return <ExamsOverview base="/panel/" viewer={profile!} showRankings />;
}
