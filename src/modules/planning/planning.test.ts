import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isoWeekday, todayIstanbul, weekStart } from "./dates";
import { apportion, distribute, suggestions } from "./distribute";
import { dayLoads, effectiveCapacity, type CapacityDay } from "./load";

// Pazartesi–Cumartesi 100 dk (etkin 85), Pazar dinlenme
const CAP: CapacityDay[] = [1, 2, 3, 4, 5, 6, 7].map((w) => ({ weekday: w, minutes: w === 7 ? 0 : 100, is_rest_day: w === 7 }));
const MON = "2026-12-07";

describe("tarihler", () => {
  it("Türkiye saatine göre bugün", () => {
    expect(todayIstanbul(new Date("2026-12-04T21:30:00Z"))).toBe("2026-12-05"); // 00:30 TSİ
    expect(todayIstanbul(new Date("2026-12-04T20:30:00Z"))).toBe("2026-12-04");
  });
  it("hafta günü, hafta başı, gün farkı", () => {
    expect(isoWeekday(MON)).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
    expect(weekStart("2026-12-10")).toBe(MON);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("yük", () => {
  it("etkin kapasite %85, dinlenme günü 0", () => {
    expect(effectiveCapacity(CAP, MON)).toBe(85);
    expect(effectiveCapacity(CAP, "2026-12-13")).toBe(0);
  });
  it("günlük yük branşlara ayrılır ve aşım hesaplanır", () => {
    const [d] = dayLoads([MON], [
      { planned_date: MON, estimated_minutes: 60, assignment_id: "a", subject_code: "matematik" },
      { planned_date: MON, estimated_minutes: 40, assignment_id: "b", subject_code: "fen" },
    ], CAP);
    expect(d).toMatchObject({ total: 100, capacity: 85, overflow: 15, bySubject: { matematik: 60, fen: 40 } });
  });
  it("düzenlenen ödev kendi yükünden hariç tutulabilir", () => {
    const [d] = dayLoads([MON], [{ planned_date: MON, estimated_minutes: 60, assignment_id: "a", subject_code: "matematik" }], CAP, "a");
    expect(d!.total).toBe(0);
  });
});

describe("otomatik dağıtım", () => {
  it("apportion toplamı korur", () => {
    expect(apportion(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(apportion(10, [0, 0])).toEqual([5, 5]);
    expect(apportion(7, [3, 1]).reduce((a, b) => a + b)).toBe(7);
  });

  it("100 soru: dinlenme günü ve teslim günü atlanır, toplam korunur", () => {
    // Pazartesi'den sonraki Pazartesi'ye: Pzt–Cmt = 6 gün (Pazar dinlenme, teslim günü boş)
    const r = distribute({ from: MON, dueDate: "2026-12-14", questionCount: 100, totalMinutes: 300, capacity: CAP, existingLoad: {} });
    expect(r.tasks.map((t) => t.planned_date)).not.toContain("2026-12-13");
    expect(r.tasks.map((t) => t.planned_date)).not.toContain("2026-12-14");
    expect(r.tasks.reduce((a, t) => a + (t.question_count ?? 0), 0)).toBe(100);
    expect(r.tasks.reduce((a, t) => a + t.estimated_minutes, 0)).toBe(300);
    expect(r.overflowDays).toEqual([]);
  });

  it("dolu günlere daha az pay verir", () => {
    const r = distribute({ from: MON, dueDate: "2026-12-09", questionCount: 40, totalMinutes: 80, capacity: CAP, existingLoad: { [MON]: 75 } });
    const mon = r.tasks.find((t) => t.planned_date === MON);
    const tue = r.tasks.find((t) => t.planned_date === "2026-12-08")!;
    expect(mon === undefined || mon.estimated_minutes < tue.estimated_minutes).toBe(true);
  });

  it("az soru birkaç güne bölünmez (gün başına en az 5 soru)", () => {
    const r = distribute({ from: MON, dueDate: "2026-12-12", questionCount: 8, totalMinutes: 16, capacity: CAP, existingLoad: {} });
    expect(r.tasks).toHaveLength(1);
    expect(r.tasks[0]!.question_count).toBe(8);
  });

  it("teslim yarın ise bugün planlanır; teslim bugünse teslim gününe", () => {
    expect(distribute({ from: MON, dueDate: "2026-12-08", questionCount: 20, totalMinutes: 40, capacity: CAP, existingLoad: {} }).tasks.map((t) => t.planned_date)).toEqual([MON]);
    const r = distribute({ from: MON, dueDate: MON, questionCount: 20, totalMinutes: 40, capacity: CAP, existingLoad: {} });
    expect(r.tasks.map((t) => t.planned_date)).toEqual([MON]);
    expect(r.note).toMatch(/teslim gününe/);
  });

  it("yalnızca dinlenme günü kalıyorsa görev üretmez ve açıklar", () => {
    const r = distribute({ from: "2026-12-13", dueDate: "2026-12-13", questionCount: 10, totalMinutes: 20, capacity: CAP, existingLoad: {} });
    expect(r.tasks).toEqual([]);
    expect(r.note).toMatch(/uygun çalışma günü yok/);
  });

  it("kapasite aşımında öneriler: kaydır, azalt, ertele", () => {
    const existing = { [MON]: 80, "2026-12-08": 80 };
    const r = distribute({ from: MON, dueDate: "2026-12-09", questionCount: 30, totalMinutes: 60, capacity: CAP, existingLoad: existing });
    expect(r.overflowDays.length).toBeGreaterThan(0);
    const s = suggestions({ ...r, questionCount: 30, totalMinutes: 60, dueDate: "2026-12-09", from: MON, capacity: CAP, existingLoad: existing, dayLabel: (d) => d });
    expect(s.map((x) => x.kind)).toContain("reduce");
    expect(s.map((x) => x.kind)).toContain("extend");
  });
});
