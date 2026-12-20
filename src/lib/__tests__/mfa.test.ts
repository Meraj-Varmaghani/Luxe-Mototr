import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MFA_ISSUER,
  base32Decode,
  base32Encode,
  decodeMfaKey,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotp,
  generateTotpSecret,
  mfaEncryptionKey,
  normalizeRecoveryCode,
  otpauthUri,
  toAsciiDigits,
  totpStepAt,
  verifyTotp,
} from "../mfa";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // base32("12345678901234567890")

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("TOTP", () => {
  it("matches the RFC 6238 SHA-1 test vectors for six digits", () => {
    expect(generateTotp(RFC_SECRET, 59_000)).toBe("287082");
    expect(generateTotp(RFC_SECRET, 1_111_111_109_000)).toBe("081804");
    expect(generateTotp(RFC_SECRET, 1_234_567_890_000)).toBe("005924");
    expect(generateTotp(RFC_SECRET, 2_000_000_000_000)).toBe("279037");
  });

  it("accepts the current valid code and reports its step", () => {
    const secret = generateTotpSecret();
    const now = Date.UTC(2026, 11, 16, 12, 0, 0);
    const code = generateTotp(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(secret, code, { now })).toEqual({ ok: true, step: totpStepAt(now) });
  });

  it("accepts user-typed spacing and Persian digits", () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    const code = generateTotp(secret, now);
    const persian = code.replace(/\d/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));
    expect(verifyTotp(secret, ` ${persian.slice(0, 3)} ${persian.slice(3)} `, { now }).ok).toBe(true);
  });

  it("tolerates one step of clock drift on either side", () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    const code = generateTotp(secret, now);
    expect(verifyTotp(secret, code, { now: now + 30_000, lastUsedStep: null }).ok).toBe(true);
    expect(verifyTotp(secret, code, { now: now - 30_000, lastUsedStep: null }).ok).toBe(true);
  });

  it("rejects an expired code and a wrong code", () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    const code = generateTotp(secret, now);
    expect(verifyTotp(secret, code, { now: now + 90_000 })).toEqual({ ok: false, reason: "invalid" });
    expect(verifyTotp(secret, code, { now: now - 90_000 })).toEqual({ ok: false, reason: "invalid" });
    const wrong = code === "000000" ? "000001" : "000000";
    expect(verifyTotp(secret, wrong, { now })).toEqual({ ok: false, reason: "invalid" });
    expect(verifyTotp(secret, "12345", { now })).toEqual({ ok: false, reason: "invalid" });
    expect(verifyTotp(secret, "abcdef", { now })).toEqual({ ok: false, reason: "invalid" });
    expect(verifyTotp("not-base32!", code, { now })).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects a replayed code once its step has been spent", () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    const code = generateTotp(secret, now);
    const first = verifyTotp(secret, code, { now });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(verifyTotp(secret, code, { now, lastUsedStep: first.step })).toEqual({
      ok: false,
      reason: "replayed",
    });
    // A later step still works; the previous step stays spent.
    const next = generateTotp(secret, now + 30_000);
    expect(verifyTotp(secret, next, { now: now + 30_000, lastUsedStep: first.step })).toEqual({
      ok: true,
      step: first.step + 1,
    });
  });

  it("round-trips base32 and builds the provisioning URI", () => {
    const bytes = crypto.randomBytes(20);
    expect(base32Decode(base32Encode(bytes))?.equals(bytes)).toBe(true);
    expect(base32Decode("****")).toBeNull();
    const secret = generateTotpSecret();
    const uri = otpauthUri("owner@example.ir", secret);
    expect(uri).toContain(`otpauth://totp/${encodeURIComponent(MFA_ISSUER)}:owner%40example.ir?`);
    const parsed = new URL(uri);
    expect(parsed.searchParams.get("secret")).toBe(secret);
    expect(parsed.searchParams.get("issuer")).toBe(MFA_ISSUER);
    expect(parsed.searchParams.get("digits")).toBe("6");
    expect(parsed.searchParams.get("period")).toBe("30");
    expect(parsed.searchParams.get("algorithm")).toBe("SHA1");
  });
});

describe("TOTP secret encryption", () => {
  const key = crypto.randomBytes(32);

  it("encrypts with AES-256-GCM and round-trips without exposing the secret", () => {
    const secret = generateTotpSecret();
    const first = encryptSecret(secret, key);
    const second = encryptSecret(secret, key);
    expect(first).not.toContain(secret);
    expect(first.startsWith("v1.")).toBe(true);
    expect(first).not.toBe(second);
    expect(decryptSecret(first, key)).toBe(secret);
    expect(decryptSecret(second, key)).toBe(secret);
  });

  it("fails to decrypt tampered ciphertext or the wrong key", () => {
    const payload = encryptSecret("JBSWY3DPEHPK3PXP", key);
    const parts = payload.split(".");
    const flipped = parts[3][0] === "A" ? "B" : "A";
    const tampered = [parts[0], parts[1], parts[2], flipped + parts[3].slice(1)].join(".");
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => decryptSecret(payload, crypto.randomBytes(32))).toThrow();
    expect(() => decryptSecret("v2.abc", key)).toThrow();
  });

  it("parses 32-byte hex and base64 keys and rejects placeholders", () => {
    const hex = key.toString("hex");
    expect(decodeMfaKey(hex)?.equals(key)).toBe(true);
    expect(decodeMfaKey(key.toString("base64"))?.equals(key)).toBe(true);
    expect(decodeMfaKey(key.toString("base64url"))?.equals(key)).toBe(true);
    expect(decodeMfaKey("change-me-to-a-long-random-string-change-me")).toBeNull();
    expect(decodeMfaKey("short")).toBeNull();
    expect(decodeMfaKey("")).toBeNull();
  });

  it("requires MFA_ENCRYPTION_KEY in production and fails closed on an invalid key", () => {
    vi.stubEnv("MFA_ENCRYPTION_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => mfaEncryptionKey()).toThrow();
    vi.stubEnv("MFA_ENCRYPTION_KEY", "placeholder-value-that-is-not-a-real-key");
    expect(() => mfaEncryptionKey()).toThrow();
    vi.stubEnv("MFA_ENCRYPTION_KEY", key.toString("hex"));
    expect(mfaEncryptionKey().equals(key)).toBe(true);
  });
});

describe("recovery codes", () => {
  it("generates ten unique 16-symbol (80-bit) codes from the unambiguous alphabet", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(normalizeRecoveryCode(code)).toHaveLength(16);
    }
  });

  it("normalises case, separators and Persian digits, keeping legacy 10-symbol codes valid", () => {
    expect(normalizeRecoveryCode("abcd-efgh-jklm-npqr")).toBe("ABCDEFGHJKLMNPQR");
    expect(normalizeRecoveryCode(" abcde fghjk ")).toBe("ABCDEFGHJK");
    expect(normalizeRecoveryCode("abcde-fghjk")).toBe("ABCDEFGHJK");
    expect(normalizeRecoveryCode("۲۳۴۵۶-۷۸۹۲۳")).toBe("2345678923");
    expect(toAsciiDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
  });
});
