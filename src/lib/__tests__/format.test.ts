import { describe, expect, it } from "vitest";
import {
  effectivePrice,
  FA_DIGITS,
  faNumber,
  formatDateFa,
  formatPrice,
  formatPriceShort,
  monthlyPayment,
  normalizeFa,
  toEnglishDigits,
  todayISO,
  trackingCode,
} from "@/lib/format";

describe("faNumber", () => {
  it("formats with Persian digits and separators", () => {
    expect(faNumber(1_234_567)).toBe("۱٬۲۳۴٬۵۶۷");
    expect(faNumber(0)).toBe("۰");
  });

  it("rounds to the nearest integer", () => {
    expect(faNumber(2.4)).toBe("۲");
    expect(faNumber(2.5)).toBe("۳");
  });
});

describe("toEnglishDigits", () => {
  it("converts Persian digits", () => {
    expect(toEnglishDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
  });

  it("converts Arabic-Indic digits", () => {
    expect(toEnglishDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
  });

  it("converts mixed input and keeps other characters", () => {
    expect(toEnglishDigits("قیمت ۱۲۳ میلیون، کد ٤٥٦")).toBe("قیمت 123 میلیون، کد 456");
  });

  it("leaves Latin digits untouched", () => {
    expect(toEnglishDigits("price 42")).toBe("price 42");
  });
});

describe("formatPrice and formatPriceShort", () => {
  it("appends the dollar unit", () => {
    expect(formatPrice(250_000)).toBe("۲۵۰٬۰۰۰ دلار");
  });

  it("uses millions above one million", () => {
    expect(formatPriceShort(3_000_000)).toBe("۳ میلیون دلار");
  });

  it("uses thousands between one thousand and one million", () => {
    expect(formatPriceShort(250_000)).toBe("۲۵۰ هزار دلار");
  });

  it("falls back to the full price below one thousand", () => {
    expect(formatPriceShort(950)).toBe("۹۵۰ دلار");
  });
});

describe("normalizeFa", () => {
  it("maps Arabic yeh and kaf to Persian letters", () => {
    expect(normalizeFa("فراري")).toBe("فراری");
    expect(normalizeFa("كيف")).toBe("کیف");
  });

  it("turns zero-width joiners into spaces and collapses whitespace", () => {
    expect(normalizeFa("مرسدس\u200cبنز")).toBe("مرسدس بنز");
    expect(normalizeFa("  بنز   کلاس   E ")).toBe("بنز کلاس e");
  });

  it("lowercases Latin text", () => {
    expect(normalizeFa("BMW M4")).toBe("bmw m4");
  });
});

describe("effectivePrice", () => {
  it("applies the discount and rounds", () => {
    expect(effectivePrice(1_000, 10)).toBe(900);
    expect(effectivePrice(999, 33)).toBe(669);
  });

  it("clamps the discount to 0..90 percent", () => {
    expect(effectivePrice(1_000, -5)).toBe(1_000);
    expect(effectivePrice(1_000, 150)).toBe(100);
  });

  it("treats invalid input as zero", () => {
    expect(effectivePrice(Number.NaN, 10)).toBe(0);
  });
});

describe("monthlyPayment", () => {
  it("computes the default 60-month plan", () => {
    expect(monthlyPayment(1_000_000)).toBe(15_429);
  });

  it("charges more with no down payment", () => {
    expect(monthlyPayment(1_000_000, 0)).toBe(19_286);
  });

  it("charges less over a longer term", () => {
    expect(monthlyPayment(1_000_000, 20, 120)).toBe(8_842);
    expect(monthlyPayment(1_000_000, 20, 120)).toBeLessThan(monthlyPayment(1_000_000));
  });

  it("returns zero when the price is fully paid upfront", () => {
    expect(monthlyPayment(1_000_000, 100)).toBe(0);
  });
});

describe("todayISO", () => {
  it("returns the local calendar date", () => {
    const now = new Date();
    const expected = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10);
    expect(todayISO()).toBe(expected);
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("formatDateFa", () => {
  it("formats an ISO date in the Persian calendar", () => {
    expect(formatDateFa("2026-03-21")).toBe("۱ فروردین ۱۴۰۵");
  });

  it("returns a dash for empty input", () => {
    expect(formatDateFa("")).toBe("-");
  });

  it("returns invalid input unchanged instead of throwing", () => {
    expect(formatDateFa("not-a-date")).toBe("not-a-date");
  });
});

describe("FA_DIGITS", () => {
  it("lists the ten Persian digits in order", () => {
    expect(FA_DIGITS).toBe("۰۱۲۳۴۵۶۷۸۹");
  });
});

describe("trackingCode", () => {
  it("produces an LM code with six digits", () => {
    expect(trackingCode()).toMatch(/^LM-[1-9]\d{5}$/);
  });
});
