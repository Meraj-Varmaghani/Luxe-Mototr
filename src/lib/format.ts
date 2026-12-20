export const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function faNumber(value: number): string {
  return Math.round(value).toLocaleString("fa-IR");
}

/**
 * Users type prices with Persian or Arabic-Indic digits. Browsers report an
 * empty `value` for those in `<input type="number">`, so filters run every
 * keystroke through this before parsing.
 */
export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

export function formatPrice(value: number): string {
  return `${faNumber(value)} دلار`;
}

/**
 * Normalise Persian/Arabic letter variants and spacing so "فراري" and "فراری"
 * both match, and repeated spaces don't break a query.
 */
export function normalizeFa(value: string): string {
  return value
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatPriceShort(value: number): string {
  if (value >= 1_000_000) return `${faNumber(value / 1_000_000)} میلیون دلار`;
  if (value >= 1_000) return `${faNumber(value / 1_000)} هزار دلار`;
  return formatPrice(value);
}

export function effectivePrice(price: number, discount: number): number {
  const numericPrice = Number(price) || 0;
  const numericDiscount = Math.min(Math.max(Number(discount) || 0, 0), 90);
  return Math.round(numericPrice * (1 - numericDiscount / 100));
}

export function monthlyPayment(
  price: number,
  downPercent = 20,
  months = 60,
  annualRate = 0.059,
): number {
  const down = Math.round(price * (downPercent / 100));
  const principal = Math.max(0, price - down);
  if (principal === 0) return 0;
  const monthlyRate = annualRate / 12;
  const factor = Math.pow(1 + monthlyRate, months);
  return Math.round((principal * (monthlyRate * factor)) / (factor - 1));
}

export function todayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function formatDateFa(isoDate: string): string {
  if (!isoDate) return "-";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function trackingCode(): string {
  return `LM-${Math.floor(100000 + Math.random() * 900000)}`;
}
