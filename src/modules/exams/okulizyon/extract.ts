// PDF'ten metin öğelerini koordinatlarıyla çıkarır (pdf.js). Tarayıcıda ve Node'da (testler) çalışır.
//
// Güvenlik: dosya bellekte işlenir, diske yazılmaz. Yazı tipi yükleme, sistem yazı tipleri ve XFA kapalıdır;
// Yalnızca metin katmanı okunur; sayfa çizilmez ve belgedeki betikler çalıştırılmaz (pdf.js betik desteği
// ayrı bir görüntüleyici bileşenidir ve burada kullanılmaz).
// Çağıran taraf boyut, dosya imzası ve süre sınırlarını ayrıca uygular (index.ts).

import { OkulizyonError, type PageText, type TextItem } from "./types";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjs: Promise<PdfJs> | null = null;
function loadPdfJs() {
  pdfjs ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
    if (typeof window !== "undefined" && !m.GlobalWorkerOptions.workerSrc) {
      m.GlobalWorkerOptions.workerSrc = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pdf.worker.min.mjs`;
    }
    return m;
  });
  return pdfjs;
}

/** Belgenin sayfa sayısını ve (tek sayfaysa) ilk sayfanın metin öğelerini döndürür */
export async function extractPdfText(bytes: Uint8Array, maxItems = 6000): Promise<{ pages: number; page: PageText }> {
  const { getDocument } = await loadPdfJs();
  const task = getDocument({
    data: bytes.slice(), // pdf.js aktarılan tamponu sahiplenir; çağıranın kopyası bozulmasın
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: true,
    maxImageSize: 1024 * 1024,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name ?? "";
    if (name === "PasswordException") throw new OkulizyonError("ENCRYPTED", "PDF parola korumalı. Parolasız, Okulizyon'un ürettiği orijinal dosyayı yükleyin.");
    throw new OkulizyonError("BROKEN", "PDF açılamadı; dosya bozuk veya desteklenmeyen biçimde.");
  }
  try {
    const pages = doc.numPages;
    if (pages !== 1) return { pages, page: { width: 0, height: 0, items: [] } };
    const p = await doc.getPage(1);
    const [, , width, height] = p.view as [number, number, number, number];
    const tc = await p.getTextContent();
    if (tc.items.length > maxItems) throw new OkulizyonError("UNKNOWN_LAYOUT", "Belgede beklenenden çok fazla metin öğesi var. Bu belge yapısı desteklenmiyor.");
    const items: TextItem[] = [];
    for (const raw of tc.items) {
      if (!("str" in raw)) continue;
      const t = raw.transform as number[];
      const style = tc.styles[raw.fontName];
      items.push({
        str: raw.str,
        x: t[4]!,
        y: height - t[5]!,
        w: raw.width,
        size: Math.hypot(t[0]!, t[1]!),
        mono: style?.fontFamily === "monospace",
      });
    }
    return { pages, page: { width, height, items } };
  } finally {
    await task.destroy();
  }
}
