// Deneme sonrası takip durumu: denemeye bağlı yanlış soruların durumlarından türetilir (ayrıca saklanmaz).
import type { WqStatus } from "@/lib/types";

export type FollowUp = "none" | "new" | "in_progress" | "done";

export const FOLLOW_UP_LABEL: Record<FollowUp, string> = {
  none: "Yanlış soru yok",
  new: "Yeni yüklendi",
  in_progress: "Çalışmalar sürüyor",
  done: "Takip tamamlandı",
};

const CLOSED: WqStatus[] = ["mastered", "retained", "dismissed"];

export function followUp(statuses: WqStatus[]): FollowUp {
  if (statuses.length === 0) return "none";
  if (statuses.every((s) => CLOSED.includes(s))) return "done";
  if (statuses.every((s) => s === "new")) return "new";
  return "in_progress";
}

/** Kazanım metinlerini karşılaştırma (veri tabanındaki app.norm_outcome ile aynı kural) */
export function normOutcome(t: string): string {
  return t.trim().replace(/[İIı]/g, "i").replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");
}
