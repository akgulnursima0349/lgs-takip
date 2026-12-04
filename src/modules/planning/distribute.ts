// Bir ödevi günlere dağıtır (öğretmen "otomatik dağıt" dediğinde).
// Kurallar: dinlenme günleri ve teslim günü atlanır (teslim günü son tekrar/kontrol için boş kalır);
// her güne kalan kapasitesiyle orantılı pay verilir; toplam soru ve süre korunur; çok küçük parçalar birleştirilir.
import { dateRange, addDays, type IsoDate } from "./dates";
import { capacityFor, effectiveCapacity, type CapacityDay } from "./load";

export type PlannedTask = { planned_date: IsoDate; question_count: number | null; estimated_minutes: number };

export type DistributeInput = {
  from: IsoDate;
  dueDate: IsoDate;
  questionCount: number | null;
  totalMinutes: number;
  capacity: CapacityDay[];
  /** O günlerde başka ödevlerden gelen mevcut yük (dakika) */
  existingLoad: Record<IsoDate, number>;
  /** Teslim gününe de görev konabilir mi (varsayılan: hayır) */
  includeDueDate?: boolean;
  /** Bir günlük parçanın en az soru sayısı; altında kalan günler birleştirilir */
  minQuestionsPerDay?: number;
};

export type DistributeResult = { tasks: PlannedTask[]; overflowDays: IsoDate[]; note: string | null };

/** Toplamı koruyarak orantılı tamsayı bölüştürme (en büyük kalan yöntemi) */
export function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum <= 0) return apportion(total, weights.map(() => 1));
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    out[i]! += 1;
    rest -= 1;
  }
  return out;
}

export function distribute(input: DistributeInput): DistributeResult {
  const { from, dueDate, questionCount, totalMinutes, capacity, existingLoad } = input;
  const minQ = input.minQuestionsPerDay ?? 5;
  const last = input.includeDueDate ? dueDate : addDays(dueDate, -1);
  let days = from <= last ? dateRange(from, last).filter((d) => !capacityFor(capacity, d).is_rest_day) : [];
  let note: string | null = null;

  if (days.length === 0) {
    // Teslim gününden başka uygun gün yoksa teslim günü kullanılır (dinlenme günü değilse)
    if (from <= dueDate && !capacityFor(capacity, dueDate).is_rest_day) {
      days = [dueDate];
      note = "Teslimden önce uygun çalışma günü yok; ödev teslim gününe planlandı.";
    } else {
      return { tasks: [], overflowDays: [], note: "Bu tarih aralığında uygun çalışma günü yok. Teslim tarihini ileri alın." };
    }
  }

  const free = (d: IsoDate) => Math.max(0, effectiveCapacity(capacity, d) - (existingLoad[d] ?? 0));

  // Soru sayısı azsa gün sayısını, gün başına en az minQ soru düşecek kadar azalt (en boş günler kalır)
  if (questionCount !== null && questionCount > 0) {
    const maxDays = Math.max(1, Math.floor(questionCount / minQ));
    if (days.length > maxDays) {
      days = [...days].sort((a, b) => free(b) - free(a) || (a < b ? -1 : 1)).slice(0, maxDays).sort();
    }
  } else {
    const maxDays = Math.max(1, Math.floor(totalMinutes / 15));
    if (days.length > maxDays) {
      days = [...days].sort((a, b) => free(b) - free(a) || (a < b ? -1 : 1)).slice(0, maxDays).sort();
    }
  }

  const weights = days.map((d) => free(d));
  const minutes = apportion(totalMinutes, weights);
  const questions = questionCount !== null && questionCount > 0 ? apportion(questionCount, weights) : null;

  const tasks: PlannedTask[] = [];
  days.forEach((d, i) => {
    const m = minutes[i]!;
    const q = questions ? questions[i]! : null;
    if (m <= 0 && (q === null || q <= 0)) return;
    tasks.push({ planned_date: d, question_count: q && q > 0 ? q : null, estimated_minutes: Math.max(1, m) });
  });

  // Kapasitesi hiç olmayan günlere sıfır pay düşebilir; toplamı korumak için tek göreve topla
  if (tasks.length === 0) {
    tasks.push({ planned_date: days[0]!, question_count: questionCount, estimated_minutes: totalMinutes });
  }

  const overflowDays = tasks
    .filter((t) => (existingLoad[t.planned_date] ?? 0) + t.estimated_minutes > effectiveCapacity(capacity, t.planned_date))
    .map((t) => t.planned_date);

  return { tasks, overflowDays, note };
}

/** Kapasite aşan günler için öneriler (öğretmen tek tıkla uygulayabilir) */
export type Suggestion =
  | { kind: "move"; from: IsoDate; to: IsoDate; label: string }
  | { kind: "reduce"; newQuestionCount: number; label: string }
  | { kind: "extend"; newDueDate: IsoDate; label: string };

export function suggestions(args: {
  tasks: PlannedTask[];
  overflowDays: IsoDate[];
  questionCount: number | null;
  totalMinutes: number;
  dueDate: IsoDate;
  from: IsoDate;
  capacity: CapacityDay[];
  existingLoad: Record<IsoDate, number>;
  dayLabel: (d: IsoDate) => string;
}): Suggestion[] {
  const out: Suggestion[] = [];
  if (args.overflowDays.length === 0) return out;
  const free = (d: IsoDate, extra = 0) => effectiveCapacity(args.capacity, d) - (args.existingLoad[d] ?? 0) - extra;
  const planned = new Map(args.tasks.map((t) => [t.planned_date, t.estimated_minutes]));

  // 1) Aşan bir günün görevini o görevi taşıyabilecek boş bir güne kaydır
  const last = addDays(args.dueDate, -1);
  const candidates = args.from <= last ? dateRange(args.from, last).filter((d) => !capacityFor(args.capacity, d).is_rest_day) : [];
  for (const d of args.overflowDays) {
    const need = planned.get(d) ?? 0;
    const target = candidates.find((c) => c !== d && free(c, planned.get(c) ?? 0) >= need);
    if (target) {
      out.push({ kind: "move", from: d, to: target, label: `Kaydır: ${args.dayLabel(d)} → ${args.dayLabel(target)}` });
      break;
    }
  }

  // 2) Soru sayısını, toplam yük kapasiteye sığacak kadar azalt
  if (args.questionCount && args.questionCount > 1) {
    const over = args.tasks.reduce((a, t) => a + Math.max(0, (args.existingLoad[t.planned_date] ?? 0) + t.estimated_minutes - effectiveCapacity(args.capacity, t.planned_date)), 0);
    const perQ = args.totalMinutes / args.questionCount;
    const reduceBy = Math.ceil(over / perQ);
    const n = Math.max(1, Math.floor((args.questionCount - reduceBy) / 5) * 5 || args.questionCount - reduceBy);
    if (n < args.questionCount && n > 0) out.push({ kind: "reduce", newQuestionCount: n, label: `Soru sayısını ${n} yap` });
  }

  // 3) Teslim tarihini ileri al (en yakın, dağıtım sığana kadar; en çok 14 gün)
  for (let i = 1; i <= 14; i++) {
    const due = addDays(args.dueDate, i);
    const r = distribute({
      from: args.from, dueDate: due, questionCount: args.questionCount, totalMinutes: args.totalMinutes,
      capacity: args.capacity, existingLoad: args.existingLoad,
    });
    if (r.tasks.length > 0 && r.overflowDays.length === 0) {
      out.push({ kind: "extend", newDueDate: due, label: `Teslimi ertele: ${args.dayLabel(due)}` });
      break;
    }
  }
  return out;
}
