"use client";

// Net gelişim grafiği: yalnızca kayıtlı denemeler noktalanır; katılınmayan deneme sıfır sayılmaz.
import { useEffect, useRef, useState } from "react";
import { chartBounds, type Point } from "@/modules/exams/report";
import { formatDate } from "@/modules/planning/dates";

export function NetChart({ points, max, color = "var(--color-iris)", height = 180, label }: {
  points: Point[]; max: number; color?: string; height?: number; label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const data = points.filter((p) => p.value !== null);
  if (data.length === 0) return null;
  const { bottom, top, step } = chartBounds(data.map((p) => p.value), max);
  const H = height, L = 30, R = 18, T = 18, B = 28;
  const showEvery = Math.max(1, Math.ceil((data.length * 64) / (W - L - R)));
  const x = (i: number) => (data.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (data.length - 1));
  const y = (v: number) => T + ((top - v) * (H - T - B)) / (top - bottom || 1);
  const ticks: number[] = [];
  for (let v = bottom; v <= top + 0.001; v += step) ticks.push(v);
  const d = data.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value!)}`).join(" ");
  return (
    <div ref={ref} className="w-full">
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={label}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e6e9f5" />
          <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-mist)">{v}</text>
        </g>
      ))}
      <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((p, i) => (
        <g key={p.examId}>
          <circle cx={x(i)} cy={y(p.value!)} r="5" fill="white" stroke={color} strokeWidth="3" />
          <text x={x(i)} y={y(p.value!) - 10} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--color-ink)">
            {p.value!.toLocaleString("tr-TR")}
          </text>
          {(i % showEvery === 0 || i === data.length - 1) && (
            <text x={x(i)} y={H - 8} textAnchor={data.length > 1 && i === 0 ? "start" : data.length > 1 && i === data.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--color-mist)">{formatDate(p.date)}</text>
          )}
        </g>
      ))}
    </svg>
    </div>
  );
}
