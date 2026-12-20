/**
 * Iranian mobile numbers are entered in several shapes. We store and compare
 * one canonical form: `09xxxxxxxxx` (11 digits).
 *
 * Accepted inputs: `09xxxxxxxxx`, `+989xxxxxxxxx`, `00989xxxxxxxxx`,
 * `989xxxxxxxxx` (and the bare `9xxxxxxxxx`) — including spaces, dashes,
 * parentheses and Persian digits.
 */
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (char) => {
    const persian = PERSIAN_DIGITS.indexOf(char);
    if (persian >= 0) return String(persian);
    return String(ARABIC_DIGITS.indexOf(char));
  });
}

export function normalizeIranPhone(input: string): string | null {
  const latin = toLatinDigits(input).trim();
  // Only phone punctuation is allowed; letters make the input invalid.
  if (!/^\+?[\d\s\-().]+$/.test(latin)) return null;

  const digits = latin.replace(/\D/g, "");
  if (!digits) return null;

  let national = digits;
  if (national.startsWith("0098")) national = national.slice(4);
  else if (national.startsWith("98") && national.length >= 12) national = national.slice(2);
  else if (national.startsWith("0")) national = national.slice(1);

  if (!/^9\d{9}$/.test(national)) return null;
  return `0${national}`;
}

/** For logs/UI: `09121234567` -> `0912***4567` */
export function maskIranPhone(phone: string): string {
  const normalized = normalizeIranPhone(phone) ?? phone.replace(/\D/g, "");
  if (normalized.length !== 11) return "***";
  return `${normalized.slice(0, 4)}***${normalized.slice(-4)}`;
}

/**
 * Shared contact-field rule for the browser and the server: empty is allowed,
 * an Iranian mobile in any common shape is allowed, and anything else must be
 * a plain 8-13 digit landline or international number (Persian digits too).
 */
export function isContactPhoneInput(value: string): boolean {
  if (value === "") return true;
  if (normalizeIranPhone(value) !== null) return true;

  const latin = toLatinDigits(value).trim();
  if (!/^[0-9+\s()-]{8,20}$/.test(latin)) return false;
  const digits = latin.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 13;
}
