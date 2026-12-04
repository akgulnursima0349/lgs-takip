import { describe, expect, it } from "vitest";
import { followUp, normOutcome } from "./followup";

describe("deneme takip durumu", () => {
  it("türetilir", () => {
    expect(followUp([])).toBe("none");
    expect(followUp(["new", "new"])).toBe("new");
    expect(followUp(["new", "asked"])).toBe("in_progress");
    expect(followUp(["mastered", "dismissed", "retained"])).toBe("done");
    expect(followUp(["mastered", "explained"])).toBe("in_progress");
  });
  it("kazanım metinleri Türkçe harf ve boşluktan bağımsız eşleşir", () => {
    expect(normOutcome("  Üslü  İFADELER ")).toBe(normOutcome("üslü ifadeler"));
  });
});
