"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OutcomeDetail } from "@/components/outcomes";
import { Loading } from "@/components/ui";
import { useSession } from "@/lib/session";

function Inner() {
  const id = useSearchParams().get("id") ?? "";
  const { profile } = useSession();
  return <OutcomeDetail id={id} viewer={profile!} />;
}
export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
