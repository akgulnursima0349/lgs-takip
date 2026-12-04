// Pedagojik dil denetimi: arayüz metinlerinde suçlayıcı, korkutucu veya kıyaslayıcı ifade olmamalı (P3, P12).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const BANNED = [/geç kaldın/i, /başarısız/i, /kaçırdın/i, /tembel/i, /rakiplerin/i, /sınıf ortalaması/i, /seriyi kaybettin/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("arayüz dili", () => {
  it("yasaklı ifade içermez", () => {
    const hits: string[] = [];
    for (const f of [...files("src/app"), ...files("src/components")]) {
      const text = readFileSync(f, "utf8");
      for (const re of BANNED) if (re.test(text)) hits.push(`${f}: ${re}`);
    }
    expect(hits).toEqual([]);
  });
  it("günün sözleri kıyas ve korku dili içermez", () => {
    const sql = readFileSync("supabase/migrations/20261204000500_quotes.sql", "utf8");
    for (const re of BANNED) expect(sql).not.toMatch(re);
    expect((sql.match(/^\s+\('/gm) ?? []).length).toBeGreaterThanOrEqual(60);
  });
});
