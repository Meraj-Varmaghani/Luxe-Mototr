/**
 * Lightweight spam scoring. No third-party service: it works from Iran,
 * costs nothing and keeps visitor data on our own server.
 *
 * Score is stored with the message so the admin can review it later.
 */
const SUSPICIOUS_TERMS = [
  "casino",
  "crypto",
  "bitcoin",
  "viagra",
  "loan",
  "forex",
  "seo service",
  "backlink",
  "شرط‌بندی",
  "شرط بندی",
  "وام فوری",
  "کازینو",
  "ارز دیجیتال",
  "لینک فالو",
];

export type SpamResult = { score: number; reasons: string[]; isSpam: boolean };

export const SPAM_THRESHOLD = 6;

export function scoreContent(input: { name: string; email: string; message: string; subject?: string }): SpamResult {
  const reasons: string[] = [];
  const message = input.message;
  const combined = `${input.subject ?? ""} ${message}`.toLowerCase();
  let score = 0;

  const links = (message.match(/https?:\/\//gi) ?? []).length;
  if (links >= 3) {
    score += 3;
    reasons.push("links");
  } else if (links === 2) {
    score += 1;
    reasons.push("links");
  }

  const hits = SUSPICIOUS_TERMS.filter((term) => combined.includes(term)).length;
  if (hits > 0) {
    score += Math.min(6, hits * 2);
    reasons.push("suspicious-terms");
  }

  const emails = (message.match(/[^\s@]+@[^\s@]+\.[^\s@]+/g) ?? []).length;
  if (emails >= 2) {
    score += 2;
    reasons.push("many-emails");
  }

  const latin = message.replace(/[^A-Za-z]/g, "");
  if (latin.length > 40) {
    const upperRatio = latin.replace(/[^A-Z]/g, "").length / latin.length;
    if (upperRatio > 0.7) {
      score += 2;
      reasons.push("uppercase");
    }
  }

  if (/(.)\1{9,}/.test(message)) {
    score += 1;
    reasons.push("repeated-chars");
  }

  const localPart = input.email.split("@")[0] ?? "";
  if (/\d{6,}/.test(localPart)) {
    score += 1;
    reasons.push("numeric-email");
  }

  if (message.trim().length < 25) {
    score += 1;
    reasons.push("short-message");
  }

  return { score, reasons, isSpam: score >= SPAM_THRESHOLD };
}
