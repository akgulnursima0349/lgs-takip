"use client";

import { LessonList } from "@/components/lessons";
import { useSession } from "@/lib/session";

export default function Page() {
  const { profile } = useSession();
  return <LessonList viewer={profile!} />;
}
