"use client";

import { OutcomeList } from "@/components/outcomes";
import { useSession } from "@/lib/session";

export default function Page() {
  const { profile } = useSession();
  return <OutcomeList viewer={profile!} />;
}
