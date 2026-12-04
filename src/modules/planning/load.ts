// Çalışma yükü hesapları (pedagojik ilke P4: günlük kapasitenin %85'i "dolu" sayılır).
// Veri tabanındaki app.effective_capacity ve app.day_load ile aynı kuralları uygular.
import { isoWeekday, type IsoDate } from "./dates";

export const CAPACITY_BUFFER = 0.85;

export type CapacityDay = { weekday: number; minutes: number; is_rest_day: boolean };
export type LoadTask = { planned_date: IsoDate; estimated_minutes: number; assignment_id: string; subject_code: string };

export function capacityFor(capacity: CapacityDay[], d: IsoDate): CapacityDay {
  return capacity.find((c) => c.weekday === isoWeekday(d)) ?? { weekday: isoWeekday(d), minutes: 0, is_rest_day: false };
}

export function effectiveCapacity(capacity: CapacityDay[], d: IsoDate): number {
  return Math.floor(capacityFor(capacity, d).minutes * CAPACITY_BUFFER);
}

export type DayLoad = {
  date: IsoDate;
  capacity: number;
  isRestDay: boolean;
  total: number;
  bySubject: Record<string, number>;
  overflow: number;
};

export function dayLoads(dates: IsoDate[], tasks: LoadTask[], capacity: CapacityDay[], excludeAssignment?: string): DayLoad[] {
  return dates.map((date) => {
    const bySubject: Record<string, number> = {};
    let total = 0;
    for (const t of tasks) {
      if (t.planned_date !== date || t.assignment_id === excludeAssignment) continue;
      bySubject[t.subject_code] = (bySubject[t.subject_code] ?? 0) + t.estimated_minutes;
      total += t.estimated_minutes;
    }
    const cap = effectiveCapacity(capacity, date);
    return { date, capacity: cap, isRestDay: capacityFor(capacity, date).is_rest_day, total, bySubject, overflow: Math.max(0, total - cap) };
  });
}
