"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageTitle } from "@/components/ui";
import { adultNav } from "@/components/shells";
import { useSession } from "@/lib/session";

// Mobil alt menüye sığmayan bölümler
export default function MorePage() {
  const { profile } = useSession();
  const items = adultNav(profile!).filter((i) => i.secondary);
  return (
    <div className="max-w-lg">
      <PageTitle title="Diğer" />
      <ul className="panel divide-y divide-line">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <li key={it.href}><Link href={it.href} className="flex items-center gap-3 px-4 py-3.5 font-bold hover:bg-sky"><Icon size={20} className="text-iris" /><span className="flex-1">{it.label}</span><ChevronRight size={18} className="text-mist" /></Link></li>
          );
        })}
      </ul>
    </div>
  );
}
