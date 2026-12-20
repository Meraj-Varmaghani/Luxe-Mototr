import { describe, expect, it } from "vitest";
import { normalizeIranPhone, maskIranPhone } from "../phone";

describe("normalizeIranPhone", () => {
  it("keeps an already canonical number", () => {
    expect(normalizeIranPhone("09123456789")).toBe("09123456789");
  });

  it("accepts the international shapes", () => {
    for (const input of ["+989123456789", "00989123456789", "989123456789"]) {
      expect(normalizeIranPhone(input)).toBe("09123456789");
    }
  });

  it("accepts the bare nine-prefixed form", () => {
    expect(normalizeIranPhone("9123456789")).toBe("09123456789");
  });

  it("ignores spaces, dashes, dots and parentheses", () => {
    for (const input of ["0912 345 6789", "0912-345-6789", "(0912) 345.6789", " ۰۹۱۲ ۳۴۵ ۶۷۸۹ "]) {
      expect(normalizeIranPhone(input)).toBe("09123456789");
    }
  });

  it("converts Persian and Arabic digits", () => {
    expect(normalizeIranPhone("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(normalizeIranPhone("٠٩١٢٣٤٥٦٧٨٩")).toBe("09123456789");
  });

  it("rejects letters, empty input and wrong prefixes", () => {
    for (const input of ["0912abc6789", "", "   ", "08123456789", "0912345", "0912345678901"]) {
      expect(normalizeIranPhone(input)).toBeNull();
    }
  });
});

describe("maskIranPhone", () => {
  it("masks the middle digits", () => {
    expect(maskIranPhone("09123456789")).toBe("0912***6789");
  });

  it("normalises before masking", () => {
    expect(maskIranPhone("+98 912 345 6789")).toBe("0912***6789");
  });

  it("returns a placeholder for unusable input", () => {
    expect(maskIranPhone("12345")).toBe("***");
    expect(maskIranPhone("")).toBe("***");
  });
});
