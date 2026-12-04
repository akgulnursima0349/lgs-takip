"use client";

// Hedef yolculuğu: başlangıçtan ana hedef liseye uzanan bir yol. Öğrencinin konumu son üç denemenin
// ortalamasıyla yerleştirilir; yakın hedefler yol üzerinde basamaklardır (P8, P9).
// Düşüş eğiliminde bile renkler nötrdür; kırmızı kullanılmaz.
import type { Approach } from "@/modules/motivation/target";
import type { TargetSchool } from "@/lib/types";

// Yol: sol alttan sağ üste yumuşak bir eğri. t ∈ [0,1] için noktayı verir.
const P0 = { x: 18, y: 112 }, P1 = { x: 120, y: 120 }, P2 = { x: 150, y: 30 }, P3 = { x: 292, y: 24 };
function at(t: number) {
  const u = 1 - t;
  return {
    x: u ** 3 * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t ** 3 * P3.x,
    y: u ** 3 * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t ** 3 * P3.y,
  };
}
const PATH = `M${P0.x},${P0.y} C${P1.x},${P1.y} ${P2.x},${P2.y} ${P3.x},${P3.y}`;

export function Journey({ targets, approach, firstScore }: { targets: TargetSchool[]; approach: Approach; firstScore: number | null }) {
  const primary = targets.find((t) => t.is_primary) ?? null;
  const top = primary?.last_year_base_score ?? null;
  const pos = approach.kind === "position" ? approach.position : null;
  const lows = [firstScore, pos, ...targets.map((t) => t.last_year_base_score)].filter((v): v is number => v !== null);
  const low = lows.length ? Math.min(...lows) - 25 : null;
  const scale = (v: number) => (top !== null && low !== null && top > low ? Math.min(1, Math.max(0, (v - low) / (top - low))) : 0);
  const me = pos !== null && top !== null ? scale(pos) : pos !== null ? 0.12 : 0;
  const meP = at(me);
  const secondary = targets.filter((t) => !t.is_primary && t.last_year_base_score !== null && top !== null && t.last_year_base_score < top);

  return (
    <svg viewBox="0 0 310 140" className="h-auto w-full" role="img"
      aria-label={primary ? `${primary.name} hedefine giden yol` : "Hedef yolu"}>
      <path d={PATH} fill="none" stroke="#d6dcf2" strokeWidth="10" strokeLinecap="round" />
      <path d={PATH} fill="none" stroke="var(--color-iris)" strokeWidth="10" strokeLinecap="round"
        pathLength={1} strokeDasharray={`${me} 1`} />
      {secondary.map((t) => {
        const p = at(scale(t.last_year_base_score!));
        return (
          <g key={t.id}>
            <circle cx={p.x} cy={p.y} r="7" fill="white" stroke="var(--color-sun)" strokeWidth="3" />
          </g>
        );
      })}
      {/* Bayrak */}
      <g transform={`translate(${P3.x - 4} ${P3.y - 2})`}>
        <line x1="0" y1="0" x2="0" y2="-22" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M0,-22 L16,-16 L0,-10 Z" fill="var(--color-sun)" />
      </g>
      {/* Öğrenci */}
      <circle cx={meP.x} cy={meP.y} r="11" fill="var(--color-iris)" stroke="white" strokeWidth="4" />
    </svg>
  );
}

export function TrendWord({ approach }: { approach: Approach }) {
  if (approach.kind !== "position" || !approach.trend) return null;
  const text = approach.trend === "up" ? "Yükseliyor" : approach.trend === "flat" ? "Dengede" : "Biraz geride";
  const arrow = approach.trend === "up" ? "↗" : approach.trend === "flat" ? "→" : "↘";
  return <span className="rounded-full bg-paper px-2.5 py-1 text-sm font-bold text-mist"><span aria-hidden>{arrow} </span>{text}</span>;
}
