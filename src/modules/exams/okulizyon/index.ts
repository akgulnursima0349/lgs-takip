// Okulizyon PDF içe aktarma girişi: dosya denetimleri → metin çıkarımı → ayrıştırma.
// Tarayıcıda ve Node'da (testler) çalışır; Node'a özgü modül kullanmaz.
import { extractPdfText } from "./extract";
import { parseOkulizyonPage } from "./parse";
import { OkulizyonError, type ParseResult } from "./types";

export * from "./types";
export { parseOkulizyonPage } from "./parse";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const PARSE_TIMEOUT_MS = 15_000;

const latin1 = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

/** Dosya imzası "%PDF-1." veya "%PDF-2." ile başlamalı; son 2 KB içinde "%%EOF" olmalı. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const head = latin1(bytes.subarray(0, 8));
  if (!head.startsWith("%PDF-1.") && !head.startsWith("%PDF-2.")) return false;
  return latin1(bytes.subarray(Math.max(0, bytes.length - 2048))).includes("%%EOF");
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new OkulizyonError("TIMEOUT", "PDF işlenirken süre sınırı aşıldı.")), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** Ham dosya baytlarından ayrıştırma. Hata mesajları kullanıcıya gösterilebilir. */
export async function parseOkulizyonPdf(bytes: Uint8Array): Promise<ParseResult> {
  try {
    if (bytes.length === 0) throw new OkulizyonError("EMPTY", "Dosya boş.");
    if (bytes.length > MAX_PDF_BYTES) throw new OkulizyonError("TOO_LARGE", "Dosya 5 MB sınırını aşıyor.");
    if (!looksLikePdf(bytes)) throw new OkulizyonError("NOT_PDF", "Dosya bir PDF değil veya eksik indirilmiş.");
    const { pages, page } = await withTimeout(extractPdfText(bytes), PARSE_TIMEOUT_MS);
    if (pages !== 1) {
      throw new OkulizyonError("MULTI_PAGE", `Belge ${pages} sayfa; otomatik okuma yalnızca tek sayfalık Okulizyon sonuç belgesini destekliyor.`);
    }
    return { ok: true, exam: parseOkulizyonPage(page) };
  } catch (e) {
    if (e instanceof OkulizyonError) return { ok: false, code: e.code, message: e.message };
    return { ok: false, code: "BROKEN", message: "PDF işlenemedi; dosya bozuk veya desteklenmeyen biçimde." };
  }
}
