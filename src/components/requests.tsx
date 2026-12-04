"use client";

import { useBase } from "./base";
import { REQUEST_KINDS, type CoordinationRequest } from "@/lib/types";
import { formatDate } from "@/modules/planning/dates";
import type { ReactNode } from "react";

export const STATUS_TR = { pending: "Bekliyor", accepted: "Kabul edildi", declined: "Kabul edilmedi", withdrawn: "Geri çekildi" } as const;

export function RequestLine({ r, title, children }: { r: CoordinationRequest; title?: ReactNode; children?: ReactNode }) {
  const { person } = useBase();
  return (
    <li className="panel px-4 py-3 text-sm">
      {title && <div className="mb-1 font-bold">{title}</div>}
      <div className="flex flex-wrap justify-between gap-2"><b>{REQUEST_KINDS[r.kind]}</b><span className="text-mist">{STATUS_TR[r.status]}</span></div>
      <p className="mt-1">{r.message}</p>
      <p className="mt-1 text-mist">{person(r.from_user)}, {formatDate(r.created_at.slice(0, 10))}</p>
      {r.response && <p className="mt-2 rounded-lg bg-sky px-3 py-2">Yanıt: {r.response}</p>}
      {children}
    </li>
  );
}

