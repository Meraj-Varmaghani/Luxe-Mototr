import crypto from "node:crypto";

/**
 * Pure TOTP (RFC 6238), recovery-code and secret-encryption helpers.
 * Kept free of project imports so `scripts/enroll-mfa.mjs` can load this file
 * directly with Node's type stripping.
 */

export const MFA_ISSUER = "Luxe Motors";
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const TOTP_WINDOW = 1;
export const MFA_CHALLENGE_TTL_SECONDS = 5 * 60;
export const RECOVERY_CODE_COUNT = 10;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PLACEHOLDER_KEY_PATTERN = /change-me|placeholder|example|secret|dev-only/i;

/** Converts Persian/Arabic-Indic digits to ASCII digits. */
export function toAsciiDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text: string): Buffer | null {
  const normalized = text.toUpperCase().replace(/[\s=-]+/g, "");
  if (!normalized || /[^A-Z2-7]/.test(normalized)) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

function hotp(secret: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac("sha1", secret).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function totpStepAt(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

export function generateTotp(secretBase32: string, nowMs = Date.now()): string {
  const key = base32Decode(secretBase32);
  if (!key) throw new Error("invalid TOTP secret");
  return hotp(key, totpStepAt(nowMs));
}

export type TotpResult = { ok: true; step: number } | { ok: false; reason: "invalid" | "replayed" };

/**
 * Verifies a 6-digit code within +/- window steps and rejects any code whose
 * time step has already been spent (a replay), including the current step.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  options: { now?: number; window?: number; lastUsedStep?: number | null } = {},
): TotpResult {
  const normalized = toAsciiDigits(code.trim()).replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(normalized)) return { ok: false, reason: "invalid" };
  const key = base32Decode(secretBase32);
  if (!key) return { ok: false, reason: "invalid" };

  const now = options.now ?? Date.now();
  const window = options.window ?? TOTP_WINDOW;
  const current = totpStepAt(now);
  let replayed = false;

  for (let delta = -window; delta <= window; delta += 1) {
    const step = current + delta;
    if (step < 0) continue;
    const expected = Buffer.from(hotp(key, step), "utf8");
    const supplied = Buffer.from(normalized, "utf8");
    if (expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied)) {
      if (options.lastUsedStep != null && step <= options.lastUsedStep) {
        replayed = true;
        continue;
      }
      return { ok: true, step };
    }
  }
  return { ok: false, reason: replayed ? "replayed" : "invalid" };
}

export function otpauthUri(accountEmail: string, secretBase32: string): string {
  const label = `${encodeURIComponent(MFA_ISSUER)}:${encodeURIComponent(accountEmail)}`;
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer: MFA_ISSUER,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function decodeMfaKey(raw: string): Buffer | null {
  const value = raw.trim();
  if (!value || PLACEHOLDER_KEY_PATTERN.test(value)) return null;
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, "hex");
  if (/^[A-Za-z0-9+/_-]{43,44}={0,2}$/.test(value)) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = Buffer.from(normalized, "base64");
    if (decoded.length === 32) return decoded;
  }
  return null;
}

const DEV_MFA_KEY = crypto.createHash("sha256").update("luxe-motors-local-dev-mfa-key").digest();

/** Reads `MFA_ENCRYPTION_KEY`; production fails closed without a real key. */
export function mfaEncryptionKey(): Buffer {
  const raw = process.env.MFA_ENCRYPTION_KEY?.trim() ?? "";
  if (raw) {
    const key = decodeMfaKey(raw);
    if (!key) throw new Error("MFA_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64)");
    return key;
  }
  if (process.env.NODE_ENV !== "production") return DEV_MFA_KEY;
  throw new Error("MFA_ENCRYPTION_KEY is required in production");
}

export function encryptSecret(plaintext: string, key: Buffer = mfaEncryptionKey()): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptSecret(payload: string, key: Buffer = mfaEncryptionKey()): string {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("unsupported secret payload");
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const ciphertext = Buffer.from(parts[3], "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("corrupt secret payload");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export const RECOVERY_CODE_LENGTH = 16;

/**
 * 16 symbols from the 32-character alphabet = 80 bits per code, grouped as
 * `XXXX-XXXX-XXXX-XXXX`. Older 10-symbol codes normalize to 10 characters and
 * remain valid until used or regenerated (the verifier accepts 8–32 symbols).
 */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    // 16 symbols × 5 bits = 80 bits = 10 bytes.
    const bytes = crypto.randomBytes((RECOVERY_CODE_LENGTH * 5) / 8);
    let buffer = 0;
    let bits = 0;
    let raw = "";
    for (const byte of bytes) {
      buffer = (buffer << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        raw += RECOVERY_ALPHABET[(buffer >>> bits) & 31];
      }
    }
    codes.add(raw.match(/.{4}/g)!.join("-"));
  }
  return [...codes];
}

/** Canonical form used both when hashing and when checking a recovery code. */
export function normalizeRecoveryCode(input: string): string {
  return toAsciiDigits(input).toUpperCase().replace(/[\s-]+/g, "");
}

export function newChallengeToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function challengeDigest(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
