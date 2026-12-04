"use client";

// Deneme eğilimi etiketi. Düşüş eğiliminde bile renkler nötrdür; öğrenciye düşüş hiç etiketlenmez.
import type { Approach } from "@/modules/motivation/target";

/** forStudent: düşüş eğilimi öğrenciye etiketlenmez (P1, P9) */
export function TrendWord({ approach, forStudent = false }: { approach: Approach; forStudent?: boolean }) {
  if (approach.kind !== "position" || !approach.trend) return null;
  if (forStudent && approach.trend === "down") return null;
  const text = approach.trend === "up" ? "Yükseliyor" : approach.trend === "flat" ? "Dengede" : "Biraz geride";
  const arrow = approach.trend === "up" ? "↗" : approach.trend === "flat" ? "→" : "↘";
  return <span className="rounded-full bg-paper px-2.5 py-1 text-sm font-bold text-mist"><span aria-hidden>{arrow} </span>{text}</span>;
}
