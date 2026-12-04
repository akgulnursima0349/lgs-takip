"use client";

import { Reports } from "@/components/reports";
import { useSession } from "@/lib/session";

export default function Page() {
  const { profile } = useSession();
  return <Reports viewer={profile!} />;
}
