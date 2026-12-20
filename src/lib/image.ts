"use client";

export async function compressImage(file: File, maxSize = 1400, quality = 0.82): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("فایل انتخاب‌شده باید تصویر باشد.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("حجم تصویر باید کمتر از ۸ مگابایت باشد.");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));

  const context = canvas.getContext("2d");
  if (!context) throw new Error("پردازش تصویر در این مرورگر ممکن نیست.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return canvas.toDataURL("image/webp", quality);
}
