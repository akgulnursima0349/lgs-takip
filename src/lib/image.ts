// Fotoğrafı tarayıcıda küçültür ve JPEG olarak yeniden kodlar.
// Yeniden kodlama, konum dahil bütün EXIF bilgilerini de temizler.
export const MAX_SIDE = 1600;

export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Lütfen bir fotoğraf seç.");
  if (file.size > 25 * 1024 * 1024) throw new Error("Fotoğraf çok büyük (25 MB üstü).");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Bu fotoğraf açılamadı. Kameradan JPEG veya PNG olarak tekrar dene.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Fotoğraf işlenemedi.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
  if (!blob) throw new Error("Fotoğraf işlenemedi.");
  return blob;
}
