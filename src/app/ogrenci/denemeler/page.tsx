"use client";

import { useBase } from "@/components/base";
import { ExamsOverview } from "@/components/exams";
import { useSession } from "@/lib/session";

export default function Page() {
  const { profile } = useSession();
  const { settings } = useBase();
  return <ExamsOverview base="/ogrenci/" viewer={profile!} showRankings={settings.show_rankings_to_student} />;
}
