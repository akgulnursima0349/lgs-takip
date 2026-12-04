"use client";

// Haftalık yük çubukları: her gün branşlara göre yığılmış süre, etkin kapasite çizgisi.
// Kapasiteyi aşan gün turuncu çerçeveyle gösterilir (kırmızı değil). "preview" yeni ödevin ekleyeceği yükü çizgili gösterir.
import { Coffee } from "lucide-react";
import { dayShort, formatDate, type IsoDate } from "@/modules/planning/dates";
import type { DayLoad } from "@/modules/planning/load";
import { useBase } from "./base";
import { minutesText } from "./ui";

export function WeekLoad({ days, preview = {}, previewColor, today }: {
  days: DayLoad[]; preview?: Record<IsoDate, number>; previewColor?: string; today?: IsoDate;
}) {
  const { subject, subjects } = useBase();
  const H = 150;
  const top = Math.max(60, ...days.map((d) => Math.max(d.capacity, d.total + (preview[d.date] ?? 0))));
  const px = (m: number) => (m / top) * H;
  const used = subjects.filter((s) => days.some((d) => d.bySubject[s.code]));

  return (
    <div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => {
          const extra = preview[d.date] ?? 0;
          const total = d.total + extra;
          const over = !d.isRestDay && total > d.capacity;
          return (
            <div key={d.date} className="flex flex-col items-center">
              <div className={`relative w-full rounded-xl ${d.isRestDay ? "bg-mint-soft" : "bg-sky"} ${over ? "ring-2 ring-sun" : ""}`} style={{ height: H }}
                title={`${formatDate(d.date)}: ${minutesText(total)} / kapasite ${minutesText(d.capacity)}`}>
                {!d.isRestDay && d.capacity > 0 && (
                  <div className="absolute inset-x-0 border-t-2 border-dashed border-mist/40" style={{ bottom: px(d.capacity) }} aria-hidden />
                )}
                <div className="absolute inset-x-1.5 bottom-0 flex flex-col-reverse overflow-hidden rounded-t-md">
                  {subjects.filter((s) => d.bySubject[s.code]).map((s) => (
                    <div key={s.code} style={{ height: px(d.bySubject[s.code]!), background: s.color }} />
                  ))}
                  {extra > 0 && (
                    <div style={{ height: px(extra), background: `repeating-linear-gradient(135deg, ${previewColor ?? "#4f5bd5"} 0 5px, transparent 5px 9px)` }} />
                  )}
                </div>
                {d.isRestDay && <span className="absolute inset-x-0 top-2 flex justify-center text-mint" title="Dinlenme günü"><Coffee size={16} aria-label="Dinlenme günü" /></span>}
              </div>
              <span className={`mt-1.5 text-xs font-bold ${d.date === today ? "text-iris" : "text-mist"}`}>{dayShort(d.date)}</span>
              <span className={`num text-xs ${over ? "font-bold text-amber" : "text-mist"}`}>{total ? `${total}′` : "–"}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mist">
        {used.map((s) => <span key={s.code} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: subject(s.code).color }} />{s.label}</span>)}
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-mist/50" />Günlük kapasite</span>
      </div>
    </div>
  );
}
