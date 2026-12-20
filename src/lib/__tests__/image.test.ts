import { describe, expect, it } from "vitest";
import { compressImage } from "../image";

function makeFile(type: string, bytes: number): File {
  return new File([new Uint8Array(bytes)], "photo.png", { type });
}

describe("compressImage guards", () => {
  it("rejects a file that is not an image", async () => {
    await expect(compressImage(makeFile("application/pdf", 16))).rejects.toThrow(
      "فایل انتخاب‌شده باید تصویر باشد.",
    );
  });

  it("rejects an image larger than eight megabytes", async () => {
    await expect(compressImage(makeFile("image/png", 8 * 1024 * 1024 + 1))).rejects.toThrow(
      "حجم تصویر باید کمتر از ۸ مگابایت باشد.",
    );
  });
});
